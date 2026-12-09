import { JQKA_TUNING, POKER_TUNING, botMove, createMatch, getPlayerView, mulberry32, pendingPlayers, reduce } from '../packages/core/src/index.ts'
import type { Mode, Seat } from '../packages/core/src/index.ts'

const CHARS = ['dredge', 'inka', 'pops', 'shank'] as const

/** One leviathan seat against three barracudas. 25% means equal strength. */
function edge(mode: Mode, matches: number): number {
  const rng = mulberry32(99).next
  let wins = 0
  for (let m = 0; m < matches; m++) {
    const seats: Seat[] = CHARS.map((c) => ({ id: c, name: c, character: c, isBot: true }))
    const hero = CHARS[m % 4]!
    let s = createMatch(mode, seats, Math.floor(rng() * 2 ** 32))
    while (s.phase !== 'MATCH_END') {
      const id = pendingPlayers(s)[0]
      s = reduce(s, id ? botMove(getPlayerView(s, id), id === hero ? 'leviathan' : 'barracuda', rng) : { type: 'TIMEOUT' })
    }
    if (s.winnerId === hero) wins++
  }
  return (100 * wins) / matches
}

const show = (label: string, value: number): void => console.log(`${value.toFixed(1)}%  ${label}`)

for (const callAt of [0.5, 0.6])
  for (const patience of [0, 0.15, 0.3])
    for (const bluffRate of [0.05, 0.3]) {
      Object.assign(JQKA_TUNING.leviathan, { callAt, patience, bluffRate })
      show(`JQKA ${JSON.stringify({ callAt, patience, bluffRate })}`, edge('JQKA', 3000))
    }

POKER_TUNING.barracuda.samples = 80
for (const nerve of [1, 1.5, 2.2])
  for (const raiseAt of [0.45, 0.6])
    for (const bluffRate of [0.1, 0.3])
      for (const respect of [0, 0.03]) {
        Object.assign(POKER_TUNING.leviathan, { nerve, raiseAt, bluffRate, respect, samples: 80 })
        show(`POKER ${JSON.stringify({ nerve, raiseAt, bluffRate, respect })}`, edge('POKER', 800))
      }
