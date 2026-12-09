import { emit, makePlayer, must, nextAlivePlayer, playerById, shuffleWith, startPenalties } from '../common.ts'
import { pokerDeck } from '../deck.ts'
import { rollInt } from '../rng.ts'
import { POKER_VALVES } from '../valves.ts'
import { evaluateBest } from './handEval.ts'
import type { BetMove, Penalty, Player, PokerMove, PokerState, Seat, Street } from '../types.ts'

const NEXT_STREET: Record<Street, { street: Street; cards: number } | null> = {
  PREFLOP: { street: 'FLOP', cards: 3 },
  FLOP: { street: 'TURN', cards: 1 },
  TURN: { street: 'RIVER', cards: 1 },
  RIVER: null,
}

export type LegalPoker = { check: boolean; call: number; raise: (1 | 2 | 3)[]; allIn: boolean; fold: boolean }
export type BetInfo = { phase: string; currentBet: number; players: readonly { id: string; committed: number }[]; turnIndex: number }

export function legalPokerActions(s: BetInfo, playerId: string): LegalPoker {
  const me = s.players[s.turnIndex]
  if (s.phase !== 'BETTING' || me?.id !== playerId) return { check: false, call: 0, raise: [], allIn: false, fold: false }
  return {
    check: me.committed === s.currentBet,
    call: s.currentBet - me.committed,
    raise: ([1, 2, 3] as const).filter((n) => s.currentBet + n <= POKER_VALVES),
    allIn: s.currentBet < POKER_VALVES,
    fold: true,
  }
}

const inHand = (s: PokerState): Player[] => s.players.filter((p) => p.alive && !p.folded)

export function bettingRoundDone(s: PokerState): boolean {
  return inHand(s).every((p) => p.committed === s.currentBet && (s.acted.includes(p.id) || p.committed === POKER_VALVES))
}

export function resolveSwap(p: Player, discardId: string, takeId: string): void {
  must(p.swap === 'none', 'swap already used')
  const take = p.swapOffer.find((c) => c.id === takeId)
  must(take !== undefined, 'card not offered')
  must(p.hand.some((c) => c.id === discardId), 'card not in hand')
  p.hand = p.hand.map((c) => (c.id === discardId ? take : c))
  p.swap = 'taken'
  p.swapOffer = []
}

export function pokerPenalties(s: PokerState, winners: readonly string[]): Penalty[] {
  return s.players
    .filter((p) => p.committed > 0 && !winners.includes(p.id))
    .map((p) => ({ playerId: p.id, tubes: p.committed }))
    .sort((a, b) => a.tubes - b.tubes)
}

export function createPoker(seats: readonly Seat[], seeds: readonly number[]): PokerState {
  const s: PokerState = {
    mode: 'POKER', phase: 'BETTING', rng: seeds, round: 0, players: seats.map((x) => makePlayer(x, -1)), turnIndex: 0,
    penalties: [], penaltyIndex: 0, log: [], eventCount: 0,
    deck: [], board: [], street: 'PREFLOP', dealerIndex: 0, currentBet: 1, acted: [],
  }
  deal(s, rollInt(s, seats.length))
  return s
}

function deal(s: PokerState, dealer: number): void {
  s.round++
  s.phase = 'BETTING'
  s.street = 'PREFLOP'
  s.verdict = undefined
  startPenalties(s, [])
  s.deck = shuffleWith(s, pokerDeck())
  s.board = []
  s.currentBet = 1
  s.acted = []
  s.dealerIndex = dealer
  for (const p of s.players) {
    p.hand = p.alive ? s.deck.splice(0, 2) : []
    p.committed = p.alive ? 1 : 0
    p.folded = false
    p.swap = 'none'
    p.swapOffer = []
  }
  s.turnIndex = nextAlivePlayer(s.players, dealer)
  emit(s, { type: 'ROUND', round: s.round })
}

export const nextPokerRound = (s: PokerState): void => deal(s, nextAlivePlayer(s.players, s.dealerIndex))

function finish(s: PokerState, winners: string[]): void {
  for (const p of s.players) p.stats.tubesBet += p.committed
  startPenalties(s, pokerPenalties(s, winners))
  s.phase = 'SHOWDOWN'
  emit(s, { type: 'VERDICT' })
}

function showdown(s: PokerState): void {
  const ranked = inHand(s).map((p) => ({ id: p.id, ...evaluateBest([...p.hand, ...s.board]) }))
  const top = Math.max(...ranked.map((r) => r.score))
  const winners = ranked.filter((r) => r.score === top).map((r) => r.id)
  const hands = ranked.map((r) => ({ id: r.id, category: r.category, best: r.cards.map((c) => c.id) }))
  s.verdict = { kind: 'SHOWDOWN', winners, hands }
  finish(s, winners)
}

function advanceStreet(s: PokerState): void {
  const next = NEXT_STREET[s.street]
  if (!next) return showdown(s)
  s.street = next.street
  s.board.push(...s.deck.splice(0, next.cards))
  s.acted = []
  emit(s, { type: 'STREET', street: next.street })
  if (bettingRoundDone(s)) return advanceStreet(s)
  if (next.street === 'FLOP') openSwap(s)
  else openBetting(s)
}

function openBetting(s: PokerState): void {
  s.phase = 'BETTING'
  s.turnIndex = nextAlivePlayer(s.players, s.dealerIndex, { skipFolded: true })
}

function openSwap(s: PokerState): void {
  s.phase = 'SWAP'
  for (const p of inHand(s)) p.swapOffer = s.deck.splice(0, 3)
}

function bet(s: PokerState, a: Extract<PokerMove, { type: BetMove }>): void {
  const legal = legalPokerActions(s, a.playerId)
  must(legal.fold, 'not your turn')
  const me = playerById(s, a.playerId)
  switch (a.type) {
    case 'CHECK':
      must(legal.check, 'cannot check')
      break
    case 'CALL':
      must(legal.call > 0, 'nothing to call')
      me.committed = s.currentBet
      break
    case 'RAISE':
      must(legal.raise.includes(a.amount), 'illegal raise')
      s.currentBet += a.amount
      me.committed = s.currentBet
      break
    case 'ALL_IN':
      must(legal.allIn, 'already all in')
      s.currentBet = POKER_VALVES
      me.committed = POKER_VALVES
      break
    case 'FOLD':
      me.folded = true
      break
  }
  s.acted.push(me.id)
  emit(s, { type: 'BET', by: me.id, move: a.type, total: me.committed })
  const left = inHand(s)
  if (left.length === 1) {
    const winner = left[0]!
    winner.stats.potsStolen++
    s.verdict = { kind: 'FOLDED_OUT', winners: [winner.id] }
    finish(s, [winner.id])
  } else if (!bettingRoundDone(s)) s.turnIndex = nextAlivePlayer(s.players, s.turnIndex, { skipFolded: true })
  else advanceStreet(s)
}

export function reducePoker(s: PokerState, a: PokerMove): void {
  if (a.type !== 'SWAP' && a.type !== 'SKIP_SWAP') return bet(s, a)
  must(s.phase === 'SWAP', 'no swap now')
  const me = playerById(s, a.playerId)
  must(me.alive && !me.folded, 'not in this round')
  must(me.swap === 'none', 'swap already used')
  if (a.type === 'SWAP') resolveSwap(me, a.discardId, a.takeId)
  else {
    me.swap = 'skipped'
    me.swapOffer = []
  }
  emit(s, { type: 'SWAP', by: me.id, changed: a.type === 'SWAP' })
  if (inHand(s).every((p) => p.swap !== 'none')) openBetting(s)
}

export function timeoutPoker(s: PokerState): void {
  if (s.phase === 'SWAP') {
    for (const p of inHand(s)) if (p.swap === 'none') reducePoker(s, { type: 'SKIP_SWAP', playerId: p.id })
    return
  }
  const me = s.players[s.turnIndex]!
  bet(s, { type: me.committed === s.currentBet ? 'CHECK' : 'FOLD', playerId: me.id })
}
