import { Client, type Room } from '@colyseus/sdk'
import type { Snapshot } from '@depth/core'
import type { Emote } from './chars.ts'
import type { LobbyConfig, LobbyState } from './protocol.ts'
import { useStore } from './store.ts'
import type { ChatLine } from './store.ts'

const SERVER = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:2567` : location.origin)
const TOKEN = 'liars-depth-seat'
const seatKey = (code: string): string => `liars-depth-key-${code}`
const client = new Client(SERVER)
const RETRY = { minUptime: 0, maxDelay: 2000, maxRetries: 20 }
let room: Room | null = null

function attach(r: Room): void {
  room = r
  Object.assign(r.reconnection, RETRY)
  sessionStorage.setItem(TOKEN, r.reconnectionToken)
  useStore.setState({ myId: r.sessionId, notice: '', chat: [] })
  r.onMessage('welcome', (w: { id: string; key: string }) => {
    if (room !== r) return
    localStorage.setItem(seatKey(r.roomId), w.key)
    useStore.setState({ myId: w.id })
  })
  r.onMessage('chat', (line: ChatLine) => room === r && useStore.setState({ chat: [...useStore.getState().chat, line].slice(-30) }))
  r.onMessage('chat_log', (lines: ChatLine[]) => room === r && useStore.setState({ chat: lines }))
  r.onMessage('lobby', (lobby: LobbyState) => {
    if (room !== r) return
    const { screen } = useStore.getState()
    useStore.setState({ lobby, ...(lobby.started || screen === 'table' ? {} : { screen: 'room' as const }) })
  })
  r.onMessage('snap', (snap: Snapshot) => {
    if (room !== r) return
    const s = useStore.getState()
    if (s.screen !== 'table')
      useStore.setState({
        screen: 'table', tutorial: false, speed: 1, emotes: {}, mode: snap.view.mode,
        session: {
          // The SDK queues messages while offline; a late LIAR! would hit the wrong play.
          send: (a) => r.connection.isOpen && r.send('act', a),
          emote: (kind) => r.send('emote', kind),
          leave: leaveRoom,
          rematch: () => r.send('rematch'),
          ...(snap.view.mode === 'HOLDEM' ? { chat: (text: string) => r.send('chat', text) } : {}),
        },
      })
    s.receive(snap)
  })
  r.onMessage('back_to_lobby', (lobby: LobbyState) => room === r && useStore.setState({ lobby, snap: null, session: null, screen: 'room' }))
  r.onMessage('emote', (m: { id: string; kind: Emote }) => room === r && useStore.getState().showEmote(m.id, m.kind))
  r.onDrop(() => useStore.setState({ notice: 'Mất kết nối, đang nối lại...' }))
  r.onReconnect(() => {
    sessionStorage.setItem(TOKEN, r.reconnectionToken)
    useStore.setState({ notice: '' })
  })
  r.onLeave(() => {
    if (room !== r) return
    room = null
    useStore.setState({ session: null, snap: null, lobby: null, screen: 'online', notice: 'Đã rời phòng vì mất kết nối.' })
  })
}

const me = (): { name: string; character: string } => {
  const { name, character } = useStore.getState().prefs
  return { name: name.trim(), character }
}

async function attempt(job: () => Promise<Room>, failure: string): Promise<void> {
  try {
    const r = await job()
    if (useStore.getState().screen === 'table') void r.leave()
    else attach(r)
  } catch (e) {
    console.warn(e)
    if (useStore.getState().screen !== 'table') useStore.setState({ notice: failure })
  }
}

export const createRoom = (): Promise<void> => attempt(() => client.create('depth', me()), 'Không tạo được phòng. Máy chủ chưa chạy?')
export function joinRoom(raw: string): Promise<void> {
  const code = raw.trim().toUpperCase()
  const key = localStorage.getItem(seatKey(code)) ?? ''
  return attempt(() => client.joinById(code, { ...me(), key }), 'Không vào được phòng. Kiểm tra mã, hoặc phòng đã đầy hay đã bắt đầu.')
}
export const sendConfig = (c: LobbyConfig): void => room?.send('config', c)
export const startRoom = (): void => room?.send('start')

export function leaveRoom(): void {
  const r = room
  room = null
  sessionStorage.removeItem(TOKEN)
  void r?.leave()
  useStore.setState({ session: null, snap: null, lobby: null, screen: 'online', notice: '' })
}

export async function resumeSeat(): Promise<void> {
  const token = sessionStorage.getItem(TOKEN)
  if (!token) return
  sessionStorage.removeItem(TOKEN)
  await attempt(() => client.reconnect(token), 'Phòng cũ không còn.')
}
