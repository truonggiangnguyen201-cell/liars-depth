import { rollInt, shuffle } from './rng.ts'
import { IllegalAction } from './types.ts'
import type { Card, GameState, NewEvent, Penalty, Player, Seat } from './types.ts'

export function makePlayer(seat: Seat, floodedValve: number, chips = 0): Player {
  return {
    ...seat, alive: true, hand: [], floodedValve, valvesTurned: 0, committed: 0, chips, buyIns: 1, folded: false, swap: 'none', swapOffer: [],
    stats: { lies: 0, liesSurvived: 0, calls: 0, callsRight: 0, potsStolen: 0, tubesBet: 0, bestPot: 0 },
  }
}

export function emit(s: GameState, e: NewEvent): void {
  s.log.push({ ...e, n: s.eventCount++ })
  if (s.log.length > 60) s.log.shift()
}

export function must(ok: boolean, why: string): asserts ok {
  if (!ok) throw new IllegalAction(why)
}

export function playerById(s: GameState, id: string): Player {
  const p = s.players.find((x) => x.id === id)
  must(p !== undefined, 'unknown player')
  return p
}

export const alivePlayers = (s: GameState): Player[] => s.players.filter((p) => p.alive)
export const shuffleWith = (s: { rng: readonly number[] }, cards: Card[]): Card[] => shuffle(cards, (n) => rollInt(s, n))

export function nextAlivePlayer(
  players: readonly Player[], from: number, opts: { mustHaveCards?: boolean; skipFolded?: boolean } = {},
): number {
  for (let k = 1; k <= players.length; k++) {
    const i = (from + k) % players.length
    const p = players[i]!
    if (p.alive && (!opts.mustHaveCards || p.hand.length > 0) && (!opts.skipFolded || !p.folded)) return i
  }
  return -1
}

export function startPenalties(s: GameState, queue: Penalty[]): void {
  s.penalties = queue
  s.penaltyIndex = 0
}
