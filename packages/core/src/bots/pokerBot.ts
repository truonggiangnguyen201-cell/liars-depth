import { pokerDeck } from '../deck.ts'
import { evaluateBest } from '../poker/handEval.ts'
import { legalPokerActions } from '../poker/reducer.ts'
import type { Rng } from '../rng.ts'
import { pokerRisk } from '../valves.ts'
import type { Card, Difficulty, PokerMove } from '../types.ts'
import type { PokerView } from '../view.ts'

type Tuning = { samples: number; noise: number; bluffRate: number; raiseAt: number; nerve: number; respect: number }
export const POKER_TUNING: Record<Difficulty, Tuning> = {
  minnow: { samples: 60, noise: 0.3, bluffRate: 0.05, raiseAt: 0.7, nerve: 1.9, respect: 0 },
  barracuda: { samples: 300, noise: 0.1, bluffRate: 0.12, raiseAt: 0.6, nerve: 1.5, respect: 0 },
  leviathan: { samples: 500, noise: 0.03, bluffRate: 0.1, raiseAt: 0.6, nerve: 1, respect: 0.03 },
}

export function winChance(hand: readonly Card[], board: readonly Card[], rivals: number, samples: number, rng: Rng): number {
  const seen = new Set([...hand, ...board].map((c) => c.id))
  const deck = pokerDeck().filter((c) => !seen.has(c.id))
  const missing = 5 - board.length
  const need = missing + rivals * 2
  let won = 0
  for (let n = 0; n < samples; n++) {
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rng() * (deck.length - i))
      const t = deck[i]!
      deck[i] = deck[j]!
      deck[j] = t
    }
    const full = [...board, ...deck.slice(0, missing)]
    const mine = evaluateBest([...hand, ...full]).score
    let best = true
    for (let r = 0; r < rivals && best; r++) {
      const at = missing + r * 2
      best = evaluateBest([...full, deck[at]!, deck[at + 1]!]).score <= mine
    }
    if (best) won++
  }
  return won / samples
}

const rivalsOf = (v: PokerView): number => v.players.filter((p) => p.alive && !p.folded && p.id !== v.me).length

function swapMove(v: PokerView, hand: Card[], offer: Card[], t: Tuning, rng: Rng): PokerMove {
  const rivals = rivalsOf(v)
  const tries = Math.max(40, Math.round(t.samples / 3))
  let best = winChance(hand, v.board, rivals, tries, rng) + 0.02
  let move: PokerMove = { type: 'SKIP_SWAP', playerId: v.me }
  for (const take of offer)
    for (const drop of hand) {
      const chance = winChance(hand.map((c) => (c === drop ? take : c)), v.board, rivals, tries, rng)
      if (chance > best) {
        best = chance
        move = { type: 'SWAP', playerId: v.me, discardId: drop.id, takeId: take.id }
      }
    }
  return move
}

export function pokerBot(v: PokerView, level: Difficulty, rng: Rng): PokerMove {
  const t = POKER_TUNING[level]
  const me = v.players.find((p) => p.id === v.me)!
  const hand = me.hand ?? []
  if (v.phase === 'SWAP') return swapMove(v, hand, me.swapOffer ?? [], t, rng)

  const legal = legalPokerActions(v, v.me)
  const p = winChance(hand, v.board, rivalsOf(v), t.samples, rng) + (rng() - 0.5) * t.noise - legal.call * t.respect
  const raise = (amount: number): PokerMove | null => {
    const n = legal.raise.filter((x) => x <= amount).at(-1)
    return n ? { type: 'RAISE', playerId: v.me, amount: n } : null
  }
  const opened = me.committed > 1 || v.currentBet > 3
  if (p > 0.86 && legal.allIn && rng() < 0.3) return { type: 'ALL_IN', playerId: v.me }
  if (p > t.raiseAt && !(opened && rng() < 0.5)) {
    const move = raise(p > 0.75 ? 3 : 1 + Math.floor(rng() * 2))
    if (move) return move
  }
  if (!opened && rng() < t.bluffRate) {
    const move = raise(2 + Math.floor(rng() * 2))
    if (move) return move
  }
  if (legal.check) return { type: 'CHECK', playerId: v.me }
  const stay = (1 - p) * pokerRisk(me.committed + legal.call)
  return stay <= pokerRisk(me.committed) * t.nerve ? { type: 'CALL', playerId: v.me } : { type: 'FOLD', playerId: v.me }
}
