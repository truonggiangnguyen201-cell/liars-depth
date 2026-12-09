import { randomBytes, randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { CloseCode, Room, Server } from 'colyseus'
import type { Client } from 'colyseus'
import express from 'express'
import { IllegalAction, Table, createMatch, maxSeats } from '@depth/core'
import type { CharacterId, Difficulty, Mode, PlayerAction, Seat } from '@depth/core'

const NAMES: Record<CharacterId, string> = {
  dredge: 'Dredge', inka: 'Madame Inka', pops: 'Pops', shank: 'Shank', belle: 'Coral Belle', hermie: 'Hermie',
  vesper: 'Vesper', knuckles: 'Knuckles', fig: 'Prof. Fig', inkwell: 'Agent Inkwell', astra: 'Madame Astra', ledger: 'Ledger', brick: 'Brick', book: 'The Book',
}
const CHARACTERS = Object.keys(NAMES) as CharacterId[]
const LEVELS: Difficulty[] = ['minnow', 'barracuda', 'leviathan']
const MODES: Mode[] = ['JQKA', 'POKER', 'HOLDEM']
const EMOTES = ['emote_wary', 'emote_smug', 'emote_scared', 'emote_dead']
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const RECONNECT_S = 30
const CHAT_MAX = 80
const CHAT_KEEP = 30
const CHAT_GAP_MS = 700
const HIDDEN_CHARS = /[\p{Cc}\u200B-\u200F\u202A-\u202E\u2066-\u2069]/gu

type Guest = { id: string; session: string; key: string; name: string; character: CharacterId; online: boolean; saidAt: number }
type ChatLine = { id: string; text: string; n: number }
const record = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {})
const seed = (): number => randomInt(2 ** 32)
const cryptoRandom = (): number => seed() / 2 ** 32
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

class DepthRoom extends Room {
  maxClients = 12
  maxMessagesPerSecond = 20
  private guests: Guest[] = []
  private hostId = ''
  private config = { mode: 'JQKA' as Mode, difficulty: 'barracuda' as Difficulty, bots: 0 }
  private table: Table | null = null
  private chat: ChatLine[] = []
  private chatCount = 0

  onCreate(): void {
    this.roomId = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('')
    void this.setPrivate(true)
    this.onMessage('config', (c: Client, raw: unknown) => {
      if (this.guestOf(c)?.id !== this.hostId || this.table) return
      const m = record(raw)
      const { mode, difficulty, bots } = m
      if (!MODES.includes(mode as Mode) || !LEVELS.includes(difficulty as Difficulty) || this.guests.length > maxSeats(mode as Mode)) return
      this.config = { mode: mode as Mode, difficulty: difficulty as Difficulty, bots: Number.isInteger(bots) ? Math.max(0, bots as number) : 0 }
      this.sendLobby()
    })
    this.onMessage('start', (c: Client) => {
      if (this.guestOf(c)?.id === this.hostId && !this.table) this.start()
    })
    this.onMessage('rematch', (c: Client) => {
      if (this.guestOf(c)?.id !== this.hostId || this.table?.state.phase !== 'MATCH_END') return
      this.table.stop()
      this.table = null
      this.guests = this.guests.filter((g) => g.online)
      void this.unlock()
      this.broadcast('back_to_lobby', this.lobby())
    })
    this.onMessage('act', (c: Client, raw: unknown) => this.act(c, raw))
    this.onMessage('emote', (c: Client, kind: unknown) => {
      const g = this.guestOf(c)
      if (g && typeof kind === 'string' && EMOTES.includes(kind)) this.broadcast('emote', { id: g.id, kind })
    })
    this.onMessage('chat', (c: Client, raw: unknown) => this.say(c, raw))
  }

  onJoin(c: Client, raw: unknown): void {
    const o = record(raw)
    if (this.table) return this.rejoin(c, o)
    if (this.guests.length >= maxSeats(this.config.mode)) throw new Error('room is full')
    const taken = this.guests.map((g) => g.character)
    const wanted = o.character as CharacterId
    const character = CHARACTERS.includes(wanted) && !taken.includes(wanted) ? wanted : CHARACTERS.find((x) => !taken.includes(x))!
    const name = (typeof o.name === 'string' ? o.name.trim().slice(0, 14) : '') || NAMES[character]
    const g: Guest = { id: c.sessionId, session: c.sessionId, key: randomBytes(12).toString('base64url'), name, character, online: true, saidAt: 0 }
    this.guests.push(g)
    this.hostId ||= g.id
    c.send('welcome', { id: g.id, key: g.key })
    this.sendLobby()
  }

  onDrop(c: Client): void {
    if (!this.away(c)) return
    this.sendLobby()
    this.allowReconnection(c, RECONNECT_S).catch(() => {})
  }

  onReconnect(c: Client): void {
    const g = this.guestOf(c)
    if (!g) {
      c.leave(CloseCode.CONSENTED)
      return
    }
    g.online = true
    this.hostId ||= g.id
    this.table?.setAway(g.id, false)
    c.send('welcome', { id: g.id, key: g.key })
    c.send('chat_log', this.chat)
    this.sendLobby()
    if (this.table) c.send('snap', this.table.snapshot(g.id))
  }

  onLeave(c: Client): void {
    const g = this.guestOf(c)
    if (!g) return
    if (this.table) {
      this.away(c)
      if (!this.holdem()) this.table.takeOver(g.id, 'barracuda')
      this.closeIfEmpty()
    } else {
      this.guests = this.guests.filter((x) => x !== g)
      if (this.hostId === g.id) this.hostId = this.guests.find((x) => x.online)?.id ?? ''
      this.sendLobby()
    }
  }

  onDispose(): void {
    this.table?.stop()
  }

  private guestOf(c: Client): Guest | undefined {
    return this.guests.find((g) => g.session === c.sessionId)
  }

  private holdem(): boolean {
    return this.table?.state.mode === 'HOLDEM'
  }

  private away(c: Client): Guest | undefined {
    const g = this.guestOf(c)
    if (!g) return undefined
    g.online = false
    if (this.holdem()) this.table!.setAway(g.id, true)
    if (this.hostId === g.id) this.hostId = this.guests.find((x) => x.online)?.id ?? ''
    return g
  }

  private closeIfEmpty(): void {
    if (this.guests.some((g) => g.online)) this.sendLobby()
    else void this.disconnect()
  }

  private rejoin(c: Client, o: Record<string, unknown>): void {
    if (!this.holdem() || this.table!.state.phase === 'MATCH_END') throw new Error('match already started')
    const key = typeof o.key === 'string' ? o.key : ''
    const name = typeof o.name === 'string' ? o.name : ''
    const g = this.guests.find((x) => key !== '' && x.key === key) ?? this.guests.find((x) => !x.online && name.trim() !== '' && sameName(x.name, name))
    if (!g) throw new Error('match already started')
    const stale = this.clients.find((x) => x.sessionId === g.session)
    if (g.key !== key) g.key = randomBytes(12).toString('base64url')
    g.session = c.sessionId
    g.online = true
    stale?.leave(CloseCode.CONSENTED)
    this.hostId ||= g.id
    this.table!.setAway(g.id, false)
    c.send('welcome', { id: g.id, key: g.key })
    c.send('chat_log', this.chat)
    if (this.table!.state.players.some((p) => p.id === g.id && !p.alive)) this.dispatch({ type: 'REBUY', playerId: g.id })
    c.send('snap', this.table!.snapshot(g.id))
    this.sendLobby()
  }

  private say(c: Client, raw: unknown): void {
    const g = this.guestOf(c)
    if (!g || !this.holdem() || typeof raw !== 'string') return
    const text = raw.replace(HIDDEN_CHARS, '').trim().slice(0, CHAT_MAX)
    const now = Date.now()
    if (text === '' || now - g.saidAt < CHAT_GAP_MS) return
    g.saidAt = now
    const line: ChatLine = { id: g.id, text, n: ++this.chatCount }
    this.chat = [...this.chat, line].slice(-CHAT_KEEP)
    this.broadcast('chat', line)
  }

  private act(c: Client, raw: unknown): void {
    const g = this.guestOf(c)
    if (!this.table || !g) return
    const m = record(raw)
    if (m.type === 'TIMEOUT' || (m.type === 'PLAY' && !(Array.isArray(m.cardIds) && m.cardIds.length <= 3))) return
    this.dispatch({ ...m, playerId: g.id } as PlayerAction)
  }

  private dispatch(a: PlayerAction): void {
    try {
      this.table!.dispatch(a)
    } catch (e) {
      if (!(e instanceof IllegalAction)) throw e
    }
  }

  private start(): void {
    this.guests = this.guests.filter((g) => g.online)
    const seats: Seat[] = this.guests.map(({ id, name, character }) => ({ id, name, character, isBot: false }))
    const free = CHARACTERS.filter((x) => !seats.some((s) => s.character === x)).sort(() => cryptoRandom() - 0.5)
    for (let i = 0; i < this.botCount(); i++) seats.push({ id: `bot${i}`, name: NAMES[free[i]!], character: free[i]!, isBot: true })
    if (seats.length < 2) return
    if (this.config.mode !== 'HOLDEM') void this.lock()
    this.chat = []
    const table = new Table({
      state: createMatch(this.config.mode, seats, seed(), seed(), seed(), seed()), difficulty: this.config.difficulty, rng: cryptoRandom,
      onChange: () => this.sendSnaps(),
    })
    this.table = table
    this.sendLobby()
    this.sendSnaps()
  }

  private botCount(): number {
    return Math.min(this.config.bots, maxSeats(this.config.mode) - this.guests.length)
  }

  private sendSnaps(): void {
    if (!this.table) return
    for (const c of this.clients) {
      const g = this.guestOf(c)
      if (g) c.send('snap', this.table.snapshot(g.id))
    }
  }

  private lobby(): object {
    const seats = this.guests.map(({ id, name, character, online }) => ({ id, name, character, online }))
    return { code: this.roomId, hostId: this.hostId, ...this.config, bots: this.botCount(), seats, started: this.table !== null }
  }

  private sendLobby(): void {
    this.broadcast('lobby', this.lobby())
  }
}

const port = Number(process.env.PORT ?? 2567)
const dist = fileURLToPath(new URL('../../client/dist', import.meta.url))
const server = new Server({
  express: (app) => {
    app.get('/healthz', (_req, res) => void res.send('ok'))
    app.use(express.static(dist))
  },
})
server.define('depth', DepthRoom)
await server.listen(port)
console.log(`Liar's Depth server on port ${port}`)
