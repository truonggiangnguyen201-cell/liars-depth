import { must } from './common.ts'
import { createJqka, nextJqkaRound, reduceJqka, timeoutJqka } from './jqka/reducer.ts'
import { createHoldem, nextHoldemRound, rebuyHoldem, reduceHoldem, timeoutHoldem } from './holdem/reducer.ts'
import { createPoker, nextPokerRound, reducePoker, timeoutPoker } from './poker/reducer.ts'
import { turnValve } from './valves.ts'
import type { Action, GameState, Mode, Seat } from './types.ts'

export const maxSeats = (mode: Mode): number => (mode === 'HOLDEM' ? 9 : 4)

export function createMatch(mode: Mode, seats: readonly Seat[], ...seeds: [number, ...number[]]): GameState {
  must(seats.length >= 2 && seats.length <= maxSeats(mode), `a match needs 2 to ${maxSeats(mode)} players`)
  return mode === 'POKER' ? createPoker(seats, seeds) : mode === 'HOLDEM' ? createHoldem(seats, seeds) : createJqka(seats, seeds)
}

function timeout(s: GameState): void {
  if (s.phase === 'PENALTY') turnValve(s, s.penalties[s.penaltyIndex]!.playerId)
  else if (s.phase === 'REVEAL' || s.phase === 'SHOWDOWN') s.phase = s.penalties.length > 0 ? 'PENALTY' : 'ROUND_END'
  else if (s.phase === 'MATCH_END') return
  else if (s.mode === 'JQKA') (s.phase === 'ROUND_END' ? nextJqkaRound : timeoutJqka)(s)
  else if (s.mode === 'HOLDEM') (s.phase === 'ROUND_END' ? nextHoldemRound : timeoutHoldem)(s)
  else (s.phase === 'ROUND_END' ? nextPokerRound : timeoutPoker)(s)
}

export function reduce(prev: GameState, a: Action): GameState {
  const s = structuredClone(prev)
  switch (a.type) {
    case 'TIMEOUT':
      timeout(s)
      break
    case 'TURN_VALVE':
      turnValve(s, a.playerId)
      break
    case 'PLAY':
    case 'CALL_LIAR':
      must(s.mode === 'JQKA', 'wrong mode')
      reduceJqka(s, a)
      break
    case 'REBUY':
      must(s.mode === 'HOLDEM', 'wrong mode')
      rebuyHoldem(s, a.playerId)
      break
    case 'RAISE_TO':
      must(s.mode === 'HOLDEM', 'wrong mode')
      reduceHoldem(s, a)
      break
    case 'CHECK':
    case 'CALL':
    case 'ALL_IN':
    case 'FOLD':
      if (s.mode === 'HOLDEM') reduceHoldem(s, a)
      else {
        must(s.mode === 'POKER', 'wrong mode')
        reducePoker(s, a)
      }
      break
    case 'RAISE':
    case 'SWAP':
    case 'SKIP_SWAP':
      must(s.mode === 'POKER', 'wrong mode')
      reducePoker(s, a)
      break
    default:
      must(false, 'unknown action')
  }
  return s
}
