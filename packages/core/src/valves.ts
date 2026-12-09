import { alivePlayers, emit, must, playerById } from './common.ts'
import { rollInt } from './rng.ts'
import type { GameState } from './types.ts'

export const JQKA_VALVES = 6
export const POKER_VALVES = 8
const GOD_SAVE_ODDS = 100

export const jqkaRisk = (p: { valvesTurned: number }): number => 1 / Math.max(1, JQKA_VALVES - p.valvesTurned)
export const pokerRisk = (tubes: number): number => tubes / POKER_VALVES

export function turnValve(s: GameState, playerId: string): void {
  const pen = s.penalties[s.penaltyIndex]
  must(s.phase === 'PENALTY' && pen?.playerId === playerId, 'not your valve')
  const p = playerById(s, playerId)
  const valve = s.mode === 'JQKA' ? p.valvesTurned++ : rollInt(s, POKER_VALVES)
  const flood = s.mode === 'JQKA' ? valve === p.floodedValve : valve < pen.tubes
  const saved = s.mode === 'POKER' && pen.tubes === POKER_VALVES && rollInt(s, GOD_SAVE_ODDS) === 0
  pen.result = saved ? 'saved' : flood ? 'flood' : 'dry'
  if (pen.result === 'flood') p.alive = false
  emit(s, { type: 'VALVE', by: playerId, result: pen.result })
  s.penaltyIndex++
  const alive = alivePlayers(s)
  if (alive.length === 1) {
    s.phase = 'MATCH_END'
    s.winnerId = alive[0]!.id
    emit(s, { type: 'WIN', by: s.winnerId })
  } else if (s.penaltyIndex >= s.penalties.length) s.phase = 'ROUND_END'
}
