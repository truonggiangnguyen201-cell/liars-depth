import { maxSeats } from '@depth/core'
import type { CharacterId, Difficulty, Mode } from '@depth/core'
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { CHARACTERS, CHARACTER_IDS, LEVELS, portrait } from '../chars.ts'
import { startLocal, startTutorial } from '../local.ts'
import { createRoom, joinRoom, leaveRoom, sendConfig, startRoom } from '../online.ts'
import { useStore } from '../store.ts'
import { Btn, Bubbles, RULES, Sheet, SoundToggles } from './bits.tsx'

const MODE_INFO: Record<Mode, { name: string; line: string; points: string[]; art: string[] }> = {
  JQKA: {
    name: 'JQKAce', line: 'Nói dối, hoặc bắt kẻ nói dối', art: ['face_K', 'joker', 'black_A'],
    points: ['Úp 1 đến 3 lá, luôn khai là lá bàn', 'Nghi ngờ thì bấm LIAR!', 'Lá đen bị lật, cả bàn trừ chủ lá xoay van'],
  },
  POKER: {
    name: "Liar's Poker", line: "Hold'em cược bằng hơi thở", art: ['face_A', 'card_back', 'face_Q'],
    points: ['Cược ống nước thay cho chip', 'Đổi 1 lá sau khi lật 3 lá đầu', 'Cược càng cao, thua càng dễ ngập'],
  },
  HOLDEM: {
    name: "Hold'em", line: 'Poker cổ điển, cược bằng chip', art: ['face_K', 'card_back', 'face_J'],
    points: ['1.500 chip, blind tăng dần', 'Tối đa 9 người, có chat khi chơi online', 'Hết chip được lấy lại 1.500 chip'],
  },
}
const MODES = Object.keys(MODE_INFO) as Mode[]

export function Title() {
  const go = useStore((s) => s.go)
  const [settings, setSettings] = useState(false)
  return (
    <main className="screen title">
      <Bubbles density={36} />
      <motion.img className="logo" src="art/logo.png" alt="Liar's Depth" initial={{ opacity: 0, y: 24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8 }} />
      <p className="tagline">Dưới này, mỗi hơi thở là một ván cược.</p>
      <nav>
        <Btn className="xl" onClick={() => go('modes')}>Chơi</Btn>
        <Btn tone="ghost" onClick={() => setSettings(true)}>Cài đặt</Btn>
      </nav>
      <AnimatePresence>{settings && <Sheet title="Cài đặt" onClose={() => setSettings(false)}><SoundToggles /></Sheet>}</AnimatePresence>
    </main>
  )
}

const Back = ({ to }: { to: () => void }) => <Btn tone="ghost" className="back-btn" onClick={to}>Quay lại</Btn>

export function Modes() {
  const go = useStore((s) => s.go)
  const [rules, setRules] = useState<Mode | null>(null)
  const pick = (mode: Mode): void => {
    useStore.setState({ mode })
    go('lobby')
  }
  return (
    <main className="screen menu">
      <Bubbles />
      <header><Back to={() => go('title')} /><h1>Chọn chế độ</h1></header>
      <div className="modes">
        {MODES.map((m) => (
          <article key={m} className="panel mode">
            <div className="fan" aria-hidden>{MODE_INFO[m].art.map((a) => <img key={a} src={`art/${a}.jpg`} alt="" />)}</div>
            <h2>{MODE_INFO[m].name}</h2>
            <p>{MODE_INFO[m].line}</p>
            <ul>{MODE_INFO[m].points.map((x) => <li key={x}>{x}</li>)}</ul>
            <Btn className="wide" onClick={() => pick(m)}>Chơi {MODE_INFO[m].name}</Btn>
            <div className="pair">
              {m !== 'HOLDEM' && <Btn tone="ghost" onClick={() => startTutorial(m)}>Học chơi 1 ván</Btn>}
              <Btn tone="ghost" onClick={() => setRules(m)}>Luật</Btn>
            </div>
          </article>
        ))}
      </div>
      <Btn tone="teal" onClick={() => go('online')}>Chơi online với bạn bè</Btn>
      <AnimatePresence>
        {rules && (
          <Sheet title={`Luật ${MODE_INFO[rules].name}`} onClose={() => setRules(null)}>
            <ol className="rules">{RULES[rules].map((r) => <li key={r}>{r}</li>)}</ol>
          </Sheet>
        )}
      </AnimatePresence>
    </main>
  )
}

function CharacterPicker({ taken = [] }: { taken?: CharacterId[] }) {
  const { prefs, setPrefs } = useStore()
  const c = CHARACTERS[prefs.character]
  return (
    <section className="picker">
      <div className="hero" style={{ '--tint': c.color } as React.CSSProperties}>
        <motion.img key={prefs.character} src={portrait(prefs.character, 'calm')} alt="" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} />
        <h2>{c.name}</h2>
        <p>{c.trait}</p>
      </div>
      <div className="chips" role="radiogroup" aria-label="Nhân vật">
        {CHARACTER_IDS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={id === prefs.character} aria-label={CHARACTERS[id].name} disabled={taken.includes(id)} onClick={() => setPrefs({ character: id })}>
            <img src={portrait(id, 'calm')} alt="" />
          </button>
        ))}
      </div>
    </section>
  )
}

function Choice<T extends string | number>({ label, value, items, onPick, disabled }: { label: string; value: T; items: { v: T; name: string; hint?: string }[]; onPick: (v: T) => void; disabled?: boolean }) {
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {items.map((i) => (
          <button key={i.v} type="button" aria-pressed={i.v === value} onClick={() => onPick(i.v)}>
            {i.name}{i.hint && <small>{i.hint}</small>}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
const LEVEL_ITEMS = (Object.keys(LEVELS) as Difficulty[]).map((v) => ({ v, ...LEVELS[v] }))

export function Lobby() {
  const { mode, prefs, setPrefs, go } = useStore()
  return (
    <main className="screen menu">
      <Bubbles />
      <header><Back to={() => go('modes')} /><h1>{MODE_INFO[mode].name}</h1></header>
      <div className="panel lobby">
        <CharacterPicker />
        <section className="setup">
          <Choice label="Số đối thủ" value={Math.min(prefs.bots, maxSeats(mode) - 1)} items={Array.from({ length: maxSeats(mode) - 1 }, (_, i) => ({ v: i + 1, name: String(i + 1) }))} onPick={(bots) => setPrefs({ bots })} />
          <Choice label="Độ khó" value={prefs.difficulty} items={LEVEL_ITEMS} onPick={(difficulty) => setPrefs({ difficulty })} />
          <Btn className="xl wide" onClick={() => startLocal(mode)}>Vào bàn</Btn>
        </section>
      </div>
    </main>
  )
}

export function Online() {
  const { prefs, setPrefs, go, notice } = useStore()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const run = (job: () => Promise<void>) => async (): Promise<void> => {
    setBusy(true)
    await job()
    setBusy(false)
  }
  return (
    <main className="screen menu">
      <Bubbles />
      <header><Back to={() => go('modes')} /><h1>Chơi online</h1></header>
      <div className="panel lobby">
        <CharacterPicker />
        <section className="setup">
          <label className="field">Tên của bạn<input value={prefs.name} maxLength={14} placeholder="Nhập tên" onChange={(e) => setPrefs({ name: e.target.value })} /></label>
          <Btn className="xl wide" disabled={busy} onClick={run(createRoom)}>Tạo phòng</Btn>
          <label className="field">Mã phòng<input className="code" value={code} maxLength={5} placeholder="5 ký tự" autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
          <Btn tone="teal" className="wide" disabled={busy || code.length !== 5} onClick={run(() => joinRoom(code))}>Vào phòng</Btn>
          <p className="notice" role="alert">{notice}</p>
        </section>
      </div>
    </main>
  )
}

export function Room() {
  const { lobby, myId, notice } = useStore()
  if (!lobby) return null
  const host = lobby.hostId === myId
  const { mode, difficulty, bots, seats } = lobby
  const total = seats.length + bots
  return (
    <main className="screen menu">
      <Bubbles />
      <header><Back to={leaveRoom} /><h1>Phòng chờ</h1></header>
      <div className="panel lobby room">
        <section>
          <p className="muted">Gửi mã này cho bạn bè</p>
          <output className="room-code">{lobby.code}</output>
          <ul className="seats">
            {seats.map((s) => (
              <li key={s.id}><img src={portrait(s.character, 'calm')} alt="" /><b>{s.name}</b>{s.id === lobby.hostId && <small>Chủ phòng</small>}</li>
            ))}
            {Array.from({ length: bots }, (_, i) => <li key={i} className="muted"><b>Bot {i + 1}</b></li>)}
          </ul>
        </section>
        <section className="setup">
          <Choice label="Chế độ" disabled={!host} value={mode} items={MODES.filter((v) => seats.length <= maxSeats(v)).map((v) => ({ v, name: MODE_INFO[v].name }))} onPick={(v) => sendConfig({ mode: v, difficulty, bots: Math.min(bots, maxSeats(v) - seats.length) })} />
          <Choice label="Số bot" disabled={!host} value={bots} items={Array.from({ length: 9 }, (_, i) => i).filter((v) => v + seats.length <= maxSeats(mode)).map((v) => ({ v, name: String(v) }))} onPick={(v) => sendConfig({ mode, difficulty, bots: v })} />
          <Choice label="Độ khó của bot" disabled={!host} value={difficulty} items={LEVEL_ITEMS} onPick={(v) => sendConfig({ mode, difficulty: v, bots })} />
          {host
            ? <Btn className="xl wide" disabled={total < 2} onClick={startRoom}>{total < 2 ? 'Cần ít nhất 2 người' : 'Bắt đầu'}</Btn>
            : <p className="muted">Chờ chủ phòng bắt đầu</p>}
          <p className="notice" role="alert">{notice}</p>
        </section>
      </div>
    </main>
  )
}
