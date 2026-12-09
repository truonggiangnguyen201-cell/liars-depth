import { emit, makePlayer, must, nextAlivePlayer, playerById, shuffleWith, startPenalties } from '../common.ts'
import { pokerDeck } from '../deck.ts'
import { evaluateBest } from '../poker/handEval.ts'
import { rollInt } from '../rng.ts'
import type { HoldemMove, HoldemState, Player, Seat, Street } from '../types.ts'

export const START_CHIPS = 1500
export const HANDS_PER_LEVEL = 10
const LEVELS: [number, number][] = [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [600, 1200], [800, 1600], [1000, 2000]]

export function blindsAt(round: number): [number, number] {
  const i = Math.floor((round - 1) / HANDS_PER_LEVEL)
  if (i < LEVELS.length) return LEVELS[i]!
  const [sb, bb] = LEVELS.at(-1)!
  const k = 2 ** (i - LEVELS.length + 1)
  return [sb * k, bb * k]
}

const NEXT_STREET: Record<Street, { street: Street; cards: number } | null> = {
  PREFLOP: { street: 'FLOP', cards: 3 },
  FLOP: { street: 'TURN', cards: 1 },
  TURN: { street: 'RIVER', cards: 1 },
  RIVER: null,
}

type Seatish = { id: string; alive: boolean; folded: boolean; chips: number; committed: number }
export type HoldemInfo = { phase: string; currentBet: number; minRaise: number; acted: readonly string[]; turnIndex: number; players: readonly Seatish[] }
export type LegalHoldem = { check: boolean; call: number; minRaise: number; maxRaise: number; allIn: boolean; fold: boolean }

const inHand = <T extends Seatish>(players: readonly T[]): T[] => players.filter((p) => p.alive && !p.folded)

export function legalHoldemActions(s: HoldemInfo, playerId: string): LegalHoldem {
  const me = s.players[s.turnIndex]
  if (s.phase !== 'BETTING' || me?.id !== playerId) return { check: false, call: 0, minRaise: 0, maxRaise: 0, allIn: false, fold: false }
  const owed = s.currentBet - me.committed
  const max = me.committed + me.chips
  const rivalCanAct = inHand(s.players).some((p) => p.id !== me.id && p.chips > 0)
  const canRaise = !s.acted.includes(me.id) && max > s.currentBet && rivalCanAct
  return {
    check: owed <= 0,
    call: Math.min(Math.max(owed, 0), me.chips),
    minRaise: canRaise ? Math.min(s.currentBet + s.minRaise, max) : 0,
    maxRaise: canRaise ? max : 0,
    allIn: me.chips > 0 && (canRaise || me.chips <= owed),
    fold: true,
  }
}

export function holdemRoundDone(s: HoldemState): boolean {
  const actors = inHand(s.players).filter((p) => p.chips > 0)
  if (actors.length === 0) return true
  const lone = actors[0]
  if (actors.length === 1 && lone!.committed >= Math.max(...inHand(s.players).filter((p) => p !== lone).map((p) => p.committed))) return true
  return actors.every((p) => p.committed === s.currentBet && s.acted.includes(p.id))
}

function nextActor(s: HoldemState, from: number): number {
  for (let k = 1; k <= s.players.length; k++) {
    const i = (from + k) % s.players.length
    const p = s.players[i]!
    if (p.alive && !p.folded && p.chips > 0) return i
  }
  return -1
}

function putTo(p: Player, total: number): void {
  const add = Math.min(total - p.committed, p.chips)
  p.chips -= add
  p.committed += add
}

export function createHoldem(seats: readonly Seat[], seeds: readonly number[]): HoldemState {
  const s: HoldemState = {
    mode: 'HOLDEM', phase: 'BETTING', rng: seeds, round: 0, players: seats.map((x) => makePlayer(x, -1, START_CHIPS)), turnIndex: 0,
    penalties: [], penaltyIndex: 0, log: [], eventCount: 0,
    deck: [], board: [], street: 'PREFLOP', dealerIndex: 0, currentBet: 0, minRaise: 0, acted: [], waiting: false,
  }
  deal(s, rollInt(s, seats.length))
  return s
}

function deal(s: HoldemState, dealer: number): void {
  s.round++
  s.phase = 'BETTING'
  s.street = 'PREFLOP'
  s.verdict = undefined
  s.waiting = false
  startPenalties(s, [])
  s.deck = shuffleWith(s, pokerDeck())
  s.board = []
  s.acted = []
  s.dealerIndex = dealer
  for (const p of s.players) {
    p.hand = p.alive ? s.deck.splice(0, 2) : []
    p.committed = 0
    p.folded = false
  }
  const blinds = blindsAt(s.round)
  const headsUp = s.players.filter((p) => p.alive).length === 2
  const sb = headsUp ? dealer : nextAlivePlayer(s.players, dealer)
  const bb = nextAlivePlayer(s.players, sb)
  putTo(s.players[sb]!, blinds[0])
  putTo(s.players[bb]!, blinds[1])
  s.currentBet = blinds[1]
  s.minRaise = blinds[1]
  emit(s, { type: 'ROUND', round: s.round, blinds })
  s.turnIndex = nextActor(s, bb)
  if (holdemRoundDone(s)) advanceStreet(s)
}

export function nextHoldemRound(s: HoldemState): void {
  const alive = s.players.filter((p) => p.alive)
  if (alive.length > 1) return deal(s, nextAlivePlayer(s.players, s.dealerIndex))
  if (!s.waiting && s.players.some((p) => !p.alive && !p.isBot)) {
    s.waiting = true
    emit(s, { type: 'REBUY_WAIT' })
    return
  }
  s.phase = 'MATCH_END'
  s.winnerId = alive[0]!.id
  emit(s, { type: 'WIN', by: s.winnerId })
}

function seatOrder(s: HoldemState, ids: string[]): string[] {
  const at = (id: string): number => (s.players.findIndex((p) => p.id === id) - s.dealerIndex - 1 + s.players.length) % s.players.length
  return ids.toSorted((a, b) => at(a) - at(b))
}

// A pot slice that only one player paid into is a returned bet, so it goes back to the chips but not into `won`.
function payOut(s: HoldemState, score: (p: Player) => number): Record<string, number> {
  const contenders = inHand(s.players)
  const won: Record<string, number> = {}
  const levels = [...new Set(s.players.map((p) => p.committed))].filter((x) => x > 0).sort((a, b) => a - b)
  let prev = 0
  let winners: string[] = []
  for (const level of levels) {
    const slice = (p: Player): number => Math.min(p.committed, level) - Math.min(p.committed, prev)
    const amount = s.players.reduce((sum, p) => sum + slice(p), 0)
    const eligible = contenders.filter((p) => p.committed >= level)
    if (eligible.length > 0) {
      const top = Math.max(...eligible.map(score))
      winners = seatOrder(s, eligible.filter((p) => score(p) === top).map((p) => p.id))
    }
    const share = Math.floor(amount / winners.length)
    const contested = s.players.filter((p) => slice(p) > 0).length > 1
    winners.forEach((id, i) => {
      const amt = share + (i === 0 ? amount - share * winners.length : 0)
      playerById(s, id).chips += amt
      if (contested) won[id] = (won[id] ?? 0) + amt
    })
    prev = level
  }
  for (const [id, amount] of Object.entries(won)) {
    const p = playerById(s, id)
    p.stats.bestPot = Math.max(p.stats.bestPot, amount)
  }
  return won
}

function finish(s: HoldemState): void {
  for (const p of s.players) {
    p.stats.tubesBet += p.committed
    if (p.alive && p.chips === 0) {
      p.alive = false
      emit(s, { type: 'BUST', by: p.id })
    }
  }
  s.phase = 'SHOWDOWN'
  emit(s, { type: 'VERDICT' })
}

function showdown(s: HoldemState): void {
  const ranked = new Map(inHand(s.players).map((p) => [p.id, evaluateBest([...p.hand, ...s.board])]))
  const won = payOut(s, (p) => ranked.get(p.id)!.score)
  const hands = [...ranked].map(([id, r]) => ({ id, category: r.category, best: r.cards.map((c) => c.id) }))
  s.verdict = { kind: 'SHOWDOWN', winners: Object.keys(won).toSorted((a, b) => won[b]! - won[a]!), hands, won }
  finish(s)
}

function advanceStreet(s: HoldemState): void {
  const next = NEXT_STREET[s.street]
  if (!next) return showdown(s)
  s.street = next.street
  s.board.push(...s.deck.splice(0, next.cards))
  s.acted = []
  s.minRaise = blindsAt(s.round)[1]
  emit(s, { type: 'STREET', street: next.street })
  if (holdemRoundDone(s)) return advanceStreet(s)
  s.turnIndex = nextActor(s, s.dealerIndex)
}

export function reduceHoldem(s: HoldemState, a: HoldemMove): void {
  const legal = legalHoldemActions(s, a.playerId)
  must(legal.fold, 'not your turn')
  const me = playerById(s, a.playerId)
  const raiseTo = (total: number): void => {
    const size = total - s.currentBet
    if (size >= s.minRaise) {
      s.minRaise = size
      s.acted = []
    }
    s.currentBet = total
    putTo(me, total)
  }
  switch (a.type) {
    case 'CHECK':
      must(legal.check, 'cannot check')
      break
    case 'CALL':
      must(legal.call > 0, 'nothing to call')
      putTo(me, s.currentBet)
      break
    case 'RAISE_TO':
      must(Number.isInteger(a.total) && legal.maxRaise > 0 && a.total >= legal.minRaise && a.total <= legal.maxRaise, 'illegal raise')
      raiseTo(a.total)
      break
    case 'ALL_IN':
      must(legal.allIn, 'cannot go all in')
      if (legal.maxRaise > 0) raiseTo(legal.maxRaise)
      else putTo(me, s.currentBet)
      break
    case 'FOLD':
      me.folded = true
      break
  }
  s.acted.push(me.id)
  emit(s, { type: 'BET', by: me.id, move: a.type === 'RAISE_TO' ? 'RAISE' : a.type, total: me.committed })
  const left = inHand(s.players)
  if (left.length === 1) {
    const winner = left[0]!
    winner.stats.potsStolen++
    const won = payOut(s, () => 0)
    s.verdict = { kind: 'FOLDED_OUT', winners: [winner.id], won }
    finish(s)
  } else if (holdemRoundDone(s)) advanceStreet(s)
  else s.turnIndex = nextActor(s, s.turnIndex)
}

export function rebuyHoldem(s: HoldemState, id: string): void {
  const p = playerById(s, id)
  must(!p.alive && s.phase !== 'MATCH_END', 'cannot rebuy')
  Object.assign(p, { alive: true, folded: true, ...(s.phase === 'BETTING' ? { hand: [] } : {}), committed: 0, chips: START_CHIPS, buyIns: p.buyIns + 1 })
  emit(s, { type: 'REBUY', by: id, buyIns: p.buyIns })
  if (s.waiting) nextHoldemRound(s)
}

export function timeoutHoldem(s: HoldemState): void {
  const me = s.players[s.turnIndex]!
  reduceHoldem(s, { type: me.committed >= s.currentBet ? 'CHECK' : 'FOLD', playerId: me.id })
}
