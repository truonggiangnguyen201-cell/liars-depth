import { emit, makePlayer, must, nextAlivePlayer, playerById, shuffleWith, startPenalties } from '../common.ts'
import { TABLE_RANKS, jqkaDeck } from '../deck.ts'
import { rollInt } from '../rng.ts'
import { JQKA_VALVES } from '../valves.ts'
import type { Card, JqkaMove, JqkaState, Penalty, Player, Seat, TableRank } from '../types.ts'

export const isHonestPlay = (cards: readonly Card[], tableRank: TableRank): boolean =>
  cards.every((c) => c.rank === 'JOKER' || c.rank === tableRank)

export const isLegalPlay = (cards: readonly Card[]): boolean =>
  cards.length >= 1 && cards.length <= 3 && new Set(cards.filter((c) => c.rank !== 'JOKER').map((c) => c.rank)).size <= 1

export const mustCall = (seats: readonly { alive: boolean; cards: number }[], hasPlay: boolean): boolean =>
  hasPlay && seats.filter((p) => p.alive && p.cards > 0).length === 1

const forced = (s: JqkaState): boolean =>
  mustCall(s.players.map((p) => ({ alive: p.alive, cards: p.hand.length })), s.plays.length > 0)

export function blackPenalty(players: readonly Player[], ownerId: string, callerId: string): Penalty[] {
  const start = players.findIndex((p) => p.id === callerId)
  return players
    .map((_, k) => players[(start + k) % players.length]!)
    .filter((p) => p.alive && p.id !== ownerId)
    .map((p) => ({ playerId: p.id, tubes: 1 }))
}

export function createJqka(seats: readonly Seat[], seeds: readonly number[]): JqkaState {
  const s: JqkaState = {
    mode: 'JQKA', phase: 'TURN', rng: seeds, round: 0, players: [], turnIndex: 0, penalties: [], penaltyIndex: 0,
    log: [], eventCount: 0, tableRank: 11, plays: [],
  }
  s.players = seats.map((seat) => makePlayer(seat, rollInt(s, JQKA_VALVES)))
  deal(s, rollInt(s, seats.length))
  return s
}

function deal(s: JqkaState, starter: number): void {
  s.round++
  s.phase = 'TURN'
  s.plays = []
  s.verdict = undefined
  startPenalties(s, [])
  s.tableRank = TABLE_RANKS[rollInt(s, TABLE_RANKS.length)]!
  const deck = shuffleWith(s, jqkaDeck(s.tableRank))
  for (const p of s.players) p.hand = p.alive ? deck.splice(0, 5) : []
  s.turnIndex = starter
  emit(s, { type: 'ROUND', round: s.round, tableRank: s.tableRank })
}

export function nextJqkaRound(s: JqkaState): void {
  const loser = s.players.findIndex((p) => p.id === s.penalties[0]?.playerId)
  deal(s, s.players[loser]?.alive ? loser : nextAlivePlayer(s.players, loser))
}

export function reduceJqka(s: JqkaState, a: JqkaMove): void {
  must(s.phase === 'TURN', 'not in a turn')
  const me = s.players[s.turnIndex]!
  must(me.id === a.playerId, 'not your turn')
  const last = s.plays.at(-1)

  if (a.type === 'PLAY') {
    must(!forced(s), 'you must call LIAR')
    const played = me.hand.filter((c) => a.cardIds.includes(c.id))
    must(played.length === a.cardIds.length, 'card not in hand')
    must(isLegalPlay(played), 'illegal play')
    if (last && !isHonestPlay(last.cards, s.tableRank)) playerById(s, last.by).stats.liesSurvived++
    if (!isHonestPlay(played, s.tableRank)) me.stats.lies++
    me.hand = me.hand.filter((c) => !played.includes(c))
    s.plays.push({ by: me.id, cards: played })
    emit(s, { type: 'PLAY', by: me.id, count: played.length })
    s.turnIndex = nextAlivePlayer(s.players, s.turnIndex, { mustHaveCards: true })
    return
  }

  must(last !== undefined, 'nothing to call')
  const honest = isHonestPlay(last.cards, s.tableRank)
  const black = last.cards.some((c) => c.black)
  const loser = honest ? me.id : last.by
  me.stats.calls++
  if (!honest) me.stats.callsRight++
  s.verdict = { kind: 'LIAR_CALL', accused: last.by, caller: me.id, honest, black, cards: last.cards }
  startPenalties(s, black ? blackPenalty(s.players, last.by, me.id) : [{ playerId: loser, tubes: 1 }])
  s.phase = 'REVEAL'
  emit(s, { type: 'LIAR', by: me.id, target: last.by })
  emit(s, { type: 'VERDICT' })
}

export function timeoutJqka(s: JqkaState): void {
  const me = s.players[s.turnIndex]!
  if (forced(s)) reduceJqka(s, { type: 'CALL_LIAR', playerId: me.id })
  else reduceJqka(s, { type: 'PLAY', playerId: me.id, cardIds: [me.hand[rollInt(s, me.hand.length)]!.id] })
}
