import { holdemBot } from './bots/holdemBot.ts'
import { jqkaBot } from './bots/jqkaBot.ts'
import { pokerBot } from './bots/pokerBot.ts'
import { reduce } from './reduce.ts'
import type { Rng } from './rng.ts'
import { getPlayerView } from './view.ts'
import type { PlayerView } from './view.ts'
import type { Action, Difficulty, GameState, PlayerAction } from './types.ts'

export const TURN_MS = 20_000
export const SWAP_MS = 15_000
export const DEAL_MS = 1_900
export const VALVE_SHOW_MS = 3_600
export const GOD_SAVE_SHOW_MS = 7_100
export const REBUY_WAIT_MS = 20_000
const AWAY_MS = 1_200

export type Snapshot = { view: PlayerView; remainingMs: number; totalMs: number }

export type TableOptions = {
  state: GameState
  difficulty: Difficulty
  rng: Rng
  onChange: () => void
  untimed?: boolean
  script?: (view: PlayerView) => PlayerAction | undefined
}

export const botMove = (v: PlayerView, level: Difficulty, rng: Rng): PlayerAction => {
  if (v.phase === 'PENALTY') return { type: 'TURN_VALVE', playerId: v.me }
  return v.mode === 'POKER' ? pokerBot(v, level, rng) : v.mode === 'HOLDEM' ? holdemBot(v, level, rng) : jqkaBot(v, level, rng)
}

export function pendingPlayers(s: GameState): string[] {
  if (s.phase === 'TURN' || s.phase === 'BETTING') return [s.players[s.turnIndex]!.id]
  if (s.phase === 'SWAP') return s.players.filter((p) => p.alive && !p.folded && p.swap === 'none').map((p) => p.id)
  if (s.phase === 'PENALTY') return [s.penalties[s.penaltyIndex]!.playerId]
  return []
}

function lastValveMs(s: GameState): number {
  const last = s.log.at(-1)
  return last?.type !== 'VALVE' ? 0 : last.result === 'saved' ? GOD_SAVE_SHOW_MS : VALVE_SHOW_MS
}

function phaseMs(s: GameState): number {
  const fresh = s.log.at(-1)?.type === 'ROUND' ? DEAL_MS : 0
  switch (s.phase) {
    case 'TURN':
    case 'BETTING': return TURN_MS + fresh
    case 'SWAP': return SWAP_MS
    case 'REVEAL': return 5_200
    case 'SHOWDOWN': return s.verdict?.kind === 'FOLDED_OUT' ? 2_800 : 6_500
    case 'PENALTY': return 9_000 + lastValveMs(s)
    case 'ROUND_END': return s.mode === 'HOLDEM' && s.waiting ? REBUY_WAIT_MS : s.penalties.length > 0 ? lastValveMs(s) + 600 : 1_200
    case 'MATCH_END': return 0
  }
}

export class Table {
  state: GameState
  speed = 1
  private opts: TableOptions
  private timers: ReturnType<typeof setTimeout>[] = []
  private takeovers = new Map<string, Difficulty>()
  private away = new Set<string>()
  private window = ''
  private startedAt = 0
  private totalMs = 0

  constructor(opts: TableOptions) {
    this.opts = opts
    this.state = opts.state
    this.schedule()
  }

  dispatch(a: Action): void {
    this.state = reduce(this.state, a)
    this.schedule()
    this.opts.onChange()
  }

  takeOver(id: string, level: Difficulty): void {
    this.takeovers.set(id, level)
    this.state = { ...this.state, players: this.state.players.map((p) => (p.id === id ? { ...p, isBot: true } : p)) }
    if (pendingPlayers(this.state).includes(id)) this.scheduleBot(id)
    this.opts.onChange()
  }

  setAway(id: string, away: boolean): void {
    if (away) this.away.add(id)
    else this.away.delete(id)
    if (away && pendingPlayers(this.state).includes(id)) this.scheduleAway(id)
  }

  setSpeed(speed: number): void {
    this.speed = speed
    this.window = ''
    this.schedule()
    this.opts.onChange()
  }

  snapshot(me: string): Snapshot {
    const left = this.totalMs === 0 ? 0 : Math.max(0, this.startedAt + this.totalMs - Date.now())
    return { view: getPlayerView(this.state, me), remainingMs: left, totalMs: this.totalMs }
  }

  stop(): void {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }

  private schedule(): void {
    const s = this.state
    const key = s.phase === 'SWAP' ? `swap${s.round}` : `${s.phase}${s.eventCount}`
    if (key === this.window) return
    this.window = key
    this.stop()
    if (s.phase === 'MATCH_END') {
      this.totalMs = 0
      return
    }
    const pending = pendingPlayers(s)
    const untimed = this.opts.untimed === true && pending.length > 0
    this.startedAt = Date.now()
    this.totalMs = untimed ? 0 : s.mode === 'HOLDEM' && s.waiting ? REBUY_WAIT_MS : phaseMs(s) / this.speed
    if (!untimed) this.timers.push(setTimeout(() => this.dispatch({ type: 'TIMEOUT' }), this.totalMs))
    for (const id of pending) {
      if (this.away.has(id)) this.scheduleAway(id)
      else if (s.players.find((p) => p.id === id)!.isBot) this.scheduleBot(id)
    }
  }

  private scheduleAway(id: string): void {
    const key = this.window
    this.timers.push(
      setTimeout(() => {
        if (this.window === key && this.away.has(id) && pendingPlayers(this.state).includes(id)) this.dispatch({ type: 'TIMEOUT' })
      }, AWAY_MS / this.speed),
    )
  }

  private scheduleBot(id: string): void {
    const s = this.state
    const r = this.opts.rng()
    let wait = 1_000 + r * r * 3_000
    if (s.log.at(-1)?.type === 'ROUND') wait += DEAL_MS
    if (s.phase === 'PENALTY') wait = 1_500 + lastValveMs(s)
    this.timers.push(
      setTimeout(() => {
        const view = getPlayerView(this.state, id)
        this.dispatch(this.opts.script?.(view) ?? botMove(view, this.takeovers.get(id) ?? this.opts.difficulty, this.opts.rng))
      }, wait / this.speed),
    )
  }
}
