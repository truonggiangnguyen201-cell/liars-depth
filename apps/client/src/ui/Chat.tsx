import type { PlayerView } from '@depth/core'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store.ts'
import { seatName } from './bits.tsx'

const QUICK = ['Tố đi!', 'Bluff à?', 'Bài đẹp đấy', 'Theo không?', 'Ăn may thôi', 'GG']
const MAX = 80

export function ChatBox({ v, send }: { v: PlayerView; send: (text: string) => void }) {
  const lines = useStore((s) => s.chat)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [seen, setSeen] = useState(lines.at(-1)?.n ?? 0)
  const list = useRef<HTMLOListElement>(null)
  const last = lines.at(-1)?.n ?? 0
  useEffect(() => {
    if (!open) return
    setSeen(last)
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [open, last])
  const unread = lines.filter((l) => l.n > seen && l.id !== v.me).length
  const who = (id: string): string => {
    if (id === v.me) return 'Bạn'
    const p = v.players.find((x) => x.id === id)
    return p ? seatName(p) : '?'
  }
  const submit = (raw: string): void => {
    const t = raw.trim()
    if (t === '') return
    send(t.slice(0, MAX))
    setText('')
  }
  return (
    <div className="chat-box">
      <button type="button" className="icon-btn chat-toggle" aria-label="Chat" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>
        {unread > 0 && <i className="unread">{unread}</i>}
      </button>
      {open && (
        <div className="chat panel" role="dialog" aria-label="Chat trong bàn">
          <header><b>Chat trong bàn</b><button type="button" className="close" aria-label="Đóng chat" onClick={() => setOpen(false)}>×</button></header>
          <ol ref={list} aria-live="polite">
            {lines.length === 0 && <li className="muted">Chưa có tin nhắn</li>}
            {lines.map((l) => <li key={l.n} className={l.id === v.me ? 'mine' : ''}><b>{who(l.id)}</b> {l.text}</li>)}
          </ol>
          <div className="quick">{QUICK.map((q) => <button type="button" key={q} onClick={() => submit(q)}>{q}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); submit(text) }}>
            <input value={text} maxLength={MAX} onChange={(e) => setText(e.target.value)} placeholder="Nhắn cả bàn..." aria-label="Tin nhắn" enterKeyHint="send" autoComplete="off" />
            <button type="submit" className="btn teal" disabled={text.trim() === ''}>Gửi</button>
          </form>
        </div>
      )}
    </div>
  )
}
