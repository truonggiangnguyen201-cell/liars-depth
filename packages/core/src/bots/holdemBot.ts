import { legalHoldemActions } from '../holdem/reducer.ts'
import type { Rng } from '../rng.ts'
import type { Difficulty, HoldemMove } from '../types.ts'
import type { HoldemView } from '../view.ts'
import { winChance } from './pokerBot.ts'

type Tuning = { samples: number; noise: number; raiseEdge: number; bluffRate: number; callMul: number }
export const HOLDEM_TUNING: Record<Difficulty, Tuning> = {
  minnow: { samples: 60, noise: 0.3, raiseEdge: 0.3, bluffRate: 0.04, callMul: 1.3 },
  barracuda: { samples: 250, noise: 0.12, raiseEdge: 0.2, bluffRate: 0.08, callMul: 0.85 },
  leviathan: { samples: 400, noise: 0.05, raiseEdge: 0.15, bluffRate: 0.12, callMul: 0.7 },
}

export function holdemBot(v: HoldemView, level: Difficulty, rng: Rng): HoldemMove {
  const t = HOLDEM_TUNING[level]
  const me = v.players.find((p) => p.id === v.me)!
  const legal = legalHoldemActions(v, v.me)
  const id = { playerId: v.me }
  const rivals = v.players.filter((p) => p.alive && !p.folded && p.id !== v.me).length
  const pot = v.players.reduce((sum, p) => sum + p.committed, 0)
  const equity = winChance(me.hand ?? [], v.board, rivals, t.samples, rng) + (rng() - 0.5) * t.noise
  const fair = 1 / (rivals + 1)
  const raise = (fraction: number): HoldemMove | null => {
    if (legal.maxRaise === 0) return null
    const total = Math.max(legal.minRaise, v.currentBet + Math.round((pot * fraction) / v.blinds[1]) * v.blinds[1])
    if (total >= legal.maxRaise * 0.8) return { type: 'ALL_IN', ...id }
    return { type: 'RAISE_TO', ...id, total }
  }
  if (equity > fair + t.raiseEdge && rng() < 0.75) {
    const move = raise(equity > fair + 0.35 ? 1 : 0.5 + rng() * 0.25)
    if (move) return move
  }
  if (legal.check) {
    const bluff = rng() < t.bluffRate ? raise(0.5) : null
    return bluff ?? { type: 'CHECK', ...id }
  }
  const odds = legal.call / (pot + legal.call)
  return equity * t.callMul >= odds ? { type: 'CALL', ...id } : { type: 'FOLD', ...id }
}
