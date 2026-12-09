import { isHonestPlay, mustCall } from '../jqka/reducer.ts'
import type { Rng } from '../rng.ts'
import type { Card, Difficulty, JqkaMove } from '../types.ts'
import type { JqkaView } from '../view.ts'

type Tuning = { noise: number; callAt: number; patience: number; bluffRate: number; bait: boolean }
export const JQKA_TUNING: Record<Difficulty, Tuning> = {
  minnow: { noise: 0.5, callAt: 0.6, patience: -0.05, bluffRate: 0.35, bait: false },
  barracuda: { noise: 0.22, callAt: 0.58, patience: 0.08, bluffRate: 0.3, bait: true },
  leviathan: { noise: 0.08, callAt: 0.5, patience: 0.3, bluffRate: 0.3, bait: true },
}

const DECK = 26
const TABLE_CARDS = 8

function atLeast(n: number, good: number, unseen: number, drawn: number): number {
  const choose = (a: number, b: number): number => {
    let r = 1
    for (let i = 0; i < b; i++) r = (r * (a - i)) / (i + 1)
    return r
  }
  let p = 0
  for (let k = n; k <= Math.min(good, drawn); k++) p += (choose(good, k) * choose(unseen - good, drawn - k)) / choose(unseen, drawn)
  return p
}

export function lieChance(v: JqkaView, hand: readonly Card[]): number {
  const last = v.plays.at(-1)
  if (!last) return 0
  const good = TABLE_CARDS - hand.filter((c) => isHonestPlay([c], v.tableRank)).length
  if (last.count > good) return 1
  const held = v.players.find((p) => p.id === last.by)!.handCount + last.count
  return 1 - 0.8 * atLeast(last.count, good, DECK - hand.length, held)
}

export function jqkaBot(v: JqkaView, level: Difficulty, rng: Rng): JqkaMove {
  const t = JQKA_TUNING[level]
  const me = v.players.find((p) => p.id === v.me)!
  const hand = me.hand ?? []
  const last = v.plays.at(-1)
  const call: JqkaMove = { type: 'CALL_LIAR', playerId: v.me }
  if (mustCall(v.players.map((p) => ({ alive: p.alive, cards: p.handCount })), last !== undefined)) return call

  const honest = hand.filter((c) => isHonestPlay([c], v.tableRank))
  if (last) {
    const lie = lieChance(v, hand)
    if (lie === 1 && level !== 'minnow') return call
    const accused = v.players.find((p) => p.id === last.by)!
    const bar = t.callAt + (honest.length > 0 ? t.patience : -0.08) + (me.risk - accused.risk) * 0.2
    if (lie + (rng() - 0.5) * t.noise > bar) return call
  }

  const play = (cards: Card[]): JqkaMove => ({ type: 'PLAY', playerId: v.me, cardIds: cards.map((c) => c.id) })
  const black = honest.find((c) => c.black)
  if (black && t.bait && rng() < 0.4) return play([black, ...honest.filter((c) => c !== black)].slice(0, rng() < 0.45 ? 2 : 1))

  const fakes = hand.filter((c) => !honest.includes(c))
  if (honest.length === 0 || (fakes.length > 0 && rng() < t.bluffRate)) {
    const rank = fakes[Math.floor(rng() * fakes.length)]!.rank
    const group = fakes.filter((c) => c.rank === rank)
    return play(group.slice(0, rng() < 0.3 ? 2 : 1))
  }
  const ordered = [...honest.filter((c) => c.rank !== 'JOKER'), ...honest.filter((c) => c.rank === 'JOKER')]
  return play(ordered.slice(0, honest.length > 1 && rng() < 0.45 ? 2 : 1))
}
