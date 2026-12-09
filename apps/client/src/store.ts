import type { CharacterId, Difficulty, Mode, PlayerAction, PlayerView, Snapshot } from '@depth/core'
import { create } from 'zustand'
import { setAudio } from './audio.ts'
import type { Emote } from './chars.ts'
import type { LobbyState } from './protocol.ts'

export type Screen = 'title' | 'modes' | 'lobby' | 'online' | 'room' | 'table'
export type Snap = { view: PlayerView; endsAt: number; totalMs: number }
export type Session = { send: (a: PlayerAction) => void; emote: (e: Emote) => void; leave: () => void; fast?: () => void; rematch: () => void; chat?: (text: string) => void }
export type ChatLine = { id: string; text: string; n: number }
export type Prefs = { name: string; character: CharacterId; difficulty: Difficulty; bots: number; sfx: boolean; music: boolean }

type Store = {
  screen: Screen
  mode: Mode
  prefs: Prefs
  session: Session | null
  snap: Snap | null
  speed: number
  tutorial: boolean
  lobby: LobbyState | null
  myId: string
  notice: string
  emotes: Record<string, { kind: Emote; n: number }>
  chat: ChatLine[]
  go: (screen: Screen) => void
  setPrefs: (p: Partial<Prefs>) => void
  receive: (s: Snapshot) => void
  showEmote: (id: string, kind: Emote) => void
  quit: () => void
}

const KEY = 'liars-depth-prefs'
const DEFAULTS: Prefs = { name: '', character: 'dredge', difficulty: 'minnow', bots: 3, sfx: true, music: true }

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) }
  } catch {
    return DEFAULTS
  }
}

let emoteCount = 0

export const useStore = create<Store>()((set, get) => ({
  screen: 'title', mode: 'JQKA', prefs: loadPrefs(), session: null, snap: null, speed: 1, tutorial: false,
  lobby: null, myId: 'me', notice: '', emotes: {}, chat: [],
  go: (screen) => set({ screen, notice: '' }),
  setPrefs: (p) => {
    const prefs = { ...get().prefs, ...p }
    localStorage.setItem(KEY, JSON.stringify(prefs))
    setAudio(prefs)
    set({ prefs })
  },
  receive: ({ view, remainingMs, totalMs }) => set({ snap: { view, totalMs, endsAt: Date.now() + remainingMs } }),
  showEmote: (id, kind) => set({ emotes: { ...get().emotes, [id]: { kind, n: ++emoteCount } } }),
  quit: () => {
    get().session?.leave()
    set({ session: null, snap: null, lobby: null, emotes: {}, chat: [], tutorial: false, speed: 1, screen: 'modes' })
  },
}))

setAudio(useStore.getState().prefs)
