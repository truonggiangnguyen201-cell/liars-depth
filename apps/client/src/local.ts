import { GOD_SAVE_SHOW_MS, IllegalAction, Table, createMatch, maxSeats } from '@depth/core'
import type { GameState, Mode, PlayerView, PlayerAction, Seat, TableOptions } from '@depth/core'
import { CHARACTERS, CHARACTER_IDS, EMOTES } from './chars.ts'
import { useStore } from './store.ts'
import { tutorialScript, tutorialState } from './tutorial.ts'

const ME = 'me'
const seed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!

function open(state: GameState, extra: Partial<TableOptions>, rematch: () => void): void {
  const { receive, showEmote, prefs } = useStore.getState()
  let seen = state.eventCount
  const table: Table = new Table({
    state, difficulty: prefs.difficulty, rng: Math.random, ...extra,
    onChange: () => {
      const s = table.state
      for (const e of s.log.filter((x) => x.n >= seen))
        if (e.type === 'VERDICT' || e.type === 'VALVE') {
          const bot = s.players.find((p) => p.isBot && p.alive && Math.random() < 0.3)
          if (bot) setTimeout(() => showEmote(bot.id, EMOTES[Math.floor(Math.random() * 3)]!), e.type === 'VALVE' && e.result === 'saved' ? GOD_SAVE_SHOW_MS : 3800)
        }
      seen = s.eventCount
      if (extra.script && (s.phase === 'ROUND_END' || s.phase === 'MATCH_END')) table.stop()
      receive(table.snapshot(ME))
    },
  })
  useStore.setState({
    myId: ME, screen: 'table', speed: 1, emotes: {}, tutorial: extra.script !== undefined,
    session: {
      send: (a) => {
        try {
          table.dispatch(a)
          if (a.type === 'REBUY' && table.speed !== 1) {
            useStore.setState({ speed: 1 })
            table.setSpeed(1)
          }
        } catch (e) {
          if (!(e instanceof IllegalAction)) throw e
        }
      },
      emote: (k) => showEmote(ME, k),
      leave: () => table.stop(),
      fast: () => {
        useStore.setState({ speed: 4 })
        table.setSpeed(4)
      },
      rematch: () => {
        table.stop()
        rematch()
      },
    },
  })
  receive(table.snapshot(ME))
}

export function startLocal(mode: Mode): void {
  const { prefs } = useStore.getState()
  const rivals = CHARACTER_IDS.filter((c) => c !== prefs.character).sort(() => Math.random() - 0.5).slice(0, Math.min(prefs.bots, maxSeats(mode) - 1))
  const seats: Seat[] = [
    { id: ME, name: prefs.name.trim() || 'Bạn', character: prefs.character, isBot: false },
    ...rivals.map((c): Seat => ({ id: c, name: CHARACTERS[c].name, character: c, isBot: true })),
  ]
  useStore.setState({ mode })
  open(createMatch(mode, seats, seed()), {}, () => startLocal(mode))
}

export function startTutorial(mode: Mode): void {
  useStore.setState({ mode })
  const script = (v: PlayerView): PlayerAction | undefined => tutorialScript(v)
  open(tutorialState(mode, useStore.getState().prefs), { untimed: true, script }, () => startLocal(mode))
}
