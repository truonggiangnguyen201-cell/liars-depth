import { blindsAt, botMove, createMatch, getPlayerView, mulberry32, pendingPlayers, reduce } from '../packages/core/src/index.ts'
import type { Difficulty, Mode, Seat } from '../packages/core/src/index.ts'

const matches = Number(process.argv[2] ?? 1000)
const LEVELS: Difficulty[] = ['minnow', 'barracuda', 'leviathan', 'barracuda']
const CHARS = ['dredge', 'inka', 'pops', 'shank'] as const
const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`

const only = process.argv[3] as Mode | undefined
for (const mode of (['JQKA', 'POKER', 'HOLDEM'] as Mode[]).filter((m) => !only || m === only)) {
  const rng = mulberry32(2026).next
  const wins: Record<Difficulty, number> = { minnow: 0, barracuda: 0, leviathan: 0 }
  let rounds = 0, decisions = 0, calls = 0, right = 0, tubes = 0, seatRounds = 0, foldedOut = 0, swaps = 0, swapTaken = 0, seconds = 0, black = 0
  const started = Date.now()
  for (let m = 0; m < matches; m++) {
    const seats: Seat[] = CHARS.map((c) => ({ id: c, name: c, character: c, isBot: true }))
    const level = (id: string): Difficulty => LEVELS[(CHARS.indexOf(id as (typeof CHARS)[number]) + m) % 4]!
    let s = createMatch(mode, seats, Math.floor(rng() * 2 ** 32))
    for (let guard = 0; s.phase !== 'MATCH_END'; guard++) {
      if (guard > 50_000) throw new Error(`match ${m} of ${mode} does not end`)
      const id = pendingPlayers(s)[0]
      if (id === undefined) {
        if (s.phase === 'REVEAL' || s.phase === 'SHOWDOWN') {
          seconds += s.phase === 'REVEAL' ? 5 : 6
          if (s.verdict?.kind === 'FOLDED_OUT') foldedOut++
          if (s.verdict?.kind === 'LIAR_CALL' && s.verdict.black) black++
          for (const p of s.players) if (p.committed > 0) (tubes += p.committed), seatRounds++
        }
        s = reduce(s, { type: 'TIMEOUT' })
        continue
      }
      const move = botMove(getPlayerView(s, id), level(id), rng)
      if (move.type === 'SWAP' || move.type === 'SKIP_SWAP') {
        swaps++
        if (move.type === 'SWAP') swapTaken++
      }
      if (move.type !== 'TURN_VALVE') decisions++
      seconds += move.type === 'TURN_VALVE' ? 6 : 5
      s = reduce(s, move)
    }
    rounds += s.round
    seconds += s.round * 5
    wins[level(s.winnerId!)]++
    for (const p of s.players) (calls += p.stats.calls), (right += p.stats.callsRight)
  }
  console.log(`\n${mode}: ${matches} matches finished in ${((Date.now() - started) / 1000).toFixed(1)} s`)
  console.log(`  wins per seat: minnow ${pct(wins.minnow, matches)}, barracuda ${pct(wins.barracuda / 2, matches)}, leviathan ${pct(wins.leviathan, matches)}`)
  console.log(`  rounds/match ${(rounds / matches).toFixed(1)}, decisions/match ${(decisions / matches).toFixed(1)}, estimated minutes ${(seconds / matches / 60).toFixed(1)}`)
  if (mode === 'JQKA') console.log(`  correct LIAR calls ${pct(right, calls)}, black-card rounds ${pct(black, rounds)}`)
  else if (mode === 'HOLDEM') console.log(`  won by folds ${pct(foldedOut, rounds)}, final blinds about ${blindsAt(rounds / matches).join('/')}`)
  else console.log(`  tubes per seat ${(tubes / seatRounds).toFixed(2)}, won by folds ${pct(foldedOut, rounds)}, swaps used ${pct(swapTaken, swaps)}`)
}
