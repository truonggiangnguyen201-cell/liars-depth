import type { Card, Mode, Suit } from '@depth/core'
import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { play } from '../audio.ts'
import { rankLabel } from '../chars.ts'
import { useStore } from '../store.ts'

const SUIT_PATH: Record<Suit, string> = {
  S: 'M50 4C62 30 94 42 94 66a20 20 0 0 1-38 9c0 10 3 16 10 21H34c7-5 10-11 10-21a20 20 0 0 1-38-9C6 42 38 30 50 4z',
  H: 'M50 94C20 68 5 52 5 31A23 23 0 0 1 50 22 23 23 0 0 1 95 31c0 21-15 37-45 63z',
  D: 'M50 3 88 50 50 97 12 50z',
  C: 'M50 4a22 22 0 0 1 17 36 22 22 0 1 1-11 34c0 10 3 17 10 22H34c7-5 10-12 10-22a22 22 0 1 1-11-34A22 22 0 0 1 50 4z',
}
export const SUIT_NAME: Record<Suit, string> = { S: 'bích', H: 'cơ', D: 'rô', C: 'chuồn' }

const SuitMark = ({ suit }: { suit: Suit }) => (
  <svg viewBox="0 0 100 100" aria-hidden><path d={SUIT_PATH[suit]} fill="currentColor" /></svg>
)

export function CardFace({ card }: { card: Card }) {
  const label = rankLabel(card.rank)
  if (!card.suit) {
    const art = card.rank === 'JOKER' ? 'joker' : `${card.black ? 'black' : 'face'}_${label}`
    return (
      <div className={`face art ${card.black ? 'black' : ''}`}>
        <img src={`art/${art}.jpg`} alt="" draggable={false} />
        {card.rank === 'JOKER' && <b className="joker-tag">JOKER</b>}
      </div>
    )
  }
  const court = typeof card.rank === 'number' && card.rank >= 11 && card.rank <= 13
  return (
    <div className={`face plain ${card.suit === 'H' || card.suit === 'D' ? 'red' : ''}`}>
      <span className="index">{label}<SuitMark suit={card.suit} /></span>
      <div className="middle">{court ? <i style={{ backgroundImage: `url(art/face_${label}.jpg)` }} /> : <SuitMark suit={card.suit} />}</div>
    </div>
  )
}

export function Flip({ card, up, delay = 0 }: { card?: Card | undefined; up: boolean; delay?: number }) {
  return (
    <motion.div className="flip" initial={{ rotateY: 180 }} animate={{ rotateY: up ? 0 : 180 }} transition={{ delay, duration: 0.45, ease: 'easeInOut' }}>
      {card && <CardFace card={card} />}
      <div className="face back" />
    </motion.div>
  )
}

export const cardName = (c: Card): string =>
  c.suit ? `${rankLabel(c.rank)} ${SUIT_NAME[c.suit]}` : `${rankLabel(c.rank)}${c.black ? ' đen' : ''}`

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'brass' | 'teal' | 'ghost' | 'coral' }
export function Btn({ tone = 'brass', className = '', onClick, ...rest }: BtnProps) {
  return (
    <button
      type="button" className={`btn ${tone} ${className}`}
      onClick={(e) => {
        play('tap')
        onClick?.(e)
      }}
      {...rest}
    />
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="panel sheet" role="dialog" aria-label={title} initial={{ y: 30 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
        <Btn tone="ghost" onClick={onClose}>Đóng</Btn>
      </motion.div>
    </motion.div>
  )
}

export function SoundToggles() {
  const { prefs, setPrefs } = useStore()
  return (
    <div className="toggles">
      {(['music', 'sfx'] as const).map((k) => (
        <button key={k} type="button" className="toggle" aria-pressed={prefs[k]} onClick={() => setPrefs({ [k]: !prefs[k] })}>
          {k === 'music' ? 'Nhạc nền' : 'Hiệu ứng'}<i />
        </button>
      ))}
    </div>
  )
}

export const JQKA_RULES = [
  'Lá bàn là J, Q, K hoặc A. Mỗi lượt úp 1 đến 3 lá và khai đó là lá bàn.',
  'Các lá úp phải cùng một loại. Joker đi kèm được với mọi loại và luôn là thật.',
  'Nghi ngờ lượt ngay trước thì bấm LIAR! Ai sai người đó xoay 1 van.',
  'Bộ bài mỗi ván có 1 lá đen, cùng loại với lá bàn, có khi không ai được chia. Lá đen bị lật: người đánh nó an toàn, mọi người khác xoay 1 van.',
  'Mũ có 6 van, 1 van làm ngập. Xoay càng nhiều, lần sau càng dễ ngập.',
]
export const POKER_RULES = [
  "Texas Hold'em: 2 lá riêng, 5 lá chung, bộ 5 lá mạnh nhất thắng.",
  'Cược bằng ống nước, từ 1 đến 8. Mỗi ống là 12,5% nguy cơ ngập nếu thua.',
  'Lật 3 lá chung đầu tiên xong, mỗi người được đổi 1 lá lấy 1 trong 3 lá mới. Có người All-in trước đó thì không ai được đổi.',
  'Fold vẫn phải vặn van, nhưng chỉ với số ống đã cược.',
  'Thua với 8 ống là 100% ngập, trừ khi God Save xuất hiện: 1% thoát chết.',
  'Người thắng ván an toàn. Người cuối cùng chưa ngập thắng trận.',
]

export const HOLDEM_RULES = [
  "Texas Hold'em: 2 lá riêng, 5 lá chung, bộ 5 lá mạnh nhất thắng.",
  'Mỗi người bắt đầu với 1.500 chip. Hai người sau nhà cái (D) đặt blind nhỏ và blind lớn.',
  'Đến lượt: Fold bỏ bài, Check khi không ai cược, Call theo cược, Raise tăng cược ít nhất bằng lần tăng trước.',
  'All-in khi hết chip. Bạn chỉ ăn phần pot mà bạn đã theo đủ.',
  'Blind tăng sau mỗi 10 ván. Hết chip thì được lấy lại 1.500 chip, tên ghi thêm (lần 2), (lần 3)...',
  'Chỉ còn 1 người có chip thì bàn chờ 20 giây cho người khác lấy lại chip. Không ai lấy thì người đó thắng trận.',
]
export const seatName = (p: { name: string; buyIns: number }): string => (p.buyIns > 1 ? `${p.name} (lần ${p.buyIns})` : p.name)

export const RULES: Record<Mode, string[]> = { JQKA: JQKA_RULES, POKER: POKER_RULES, HOLDEM: HOLDEM_RULES }

export function Countdown({ endsAt, totalMs, quiet }: { endsAt: number; totalMs: number; quiet?: boolean }) {
  const [urgent, setUrgent] = useState(false)
  useEffect(() => {
    setUrgent(endsAt - Date.now() < 5000)
    const t = setTimeout(() => setUrgent(true), Math.max(0, endsAt - Date.now() - 5000))
    return () => clearTimeout(t)
  }, [endsAt])
  useEffect(() => {
    if (!urgent || quiet || totalMs === 0) return
    const t = setInterval(() => play('tick'), 1000)
    return () => clearInterval(t)
  }, [urgent, quiet, totalMs])
  if (totalMs === 0) return null
  const style: CSSProperties = { animationDuration: `${totalMs}ms`, animationDelay: `${Math.min(0, endsAt - Date.now() - totalMs)}ms` }
  return (
    <svg className={`ring ${urgent ? 'urgent' : ''}`} viewBox="0 0 100 100" aria-hidden key={endsAt}>
      <circle cx="50" cy="50" r="47" pathLength="100" style={style} />
    </svg>
  )
}

export function TurnBar({ endsAt, totalMs }: { endsAt: number; totalMs: number }) {
  const [urgent, setUrgent] = useState(false)
  useEffect(() => {
    setUrgent(endsAt - Date.now() < 5000)
    const t = setTimeout(() => setUrgent(true), Math.max(0, endsAt - Date.now() - 5000))
    return () => clearTimeout(t)
  }, [endsAt])
  if (totalMs === 0) return null
  const style: CSSProperties = { animationDuration: `${totalMs}ms`, animationDelay: `${Math.min(0, endsAt - Date.now() - totalMs)}ms` }
  return <i className={`turn-bar ${urgent ? 'urgent' : ''}`} style={style} key={endsAt} aria-hidden />
}

export function Bubbles({ density = 26, gold = false }: { density?: number; gold?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const g = cv.getContext('2d')!
    const dpr = Math.min(2, devicePixelRatio)
    let w = 0, h = 0, raf = 0, last = performance.now()
    const fit = (): void => {
      w = cv.clientWidth
      h = cv.clientHeight
      cv.width = w * dpr
      cv.height = h * dpr
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    const make = (y: number) => ({ x: Math.random() * w, y, r: 1.5 + Math.random() ** 3 * (gold ? 15 : 10), v: 16 + Math.random() * (gold ? 130 : 36), p: Math.random() * 6 })
    const all = Array.from({ length: density }, () => make(Math.random() * h))
    const draw = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      g.clearRect(0, 0, w, h)
      all.forEach((b, i) => {
        b.y -= b.v * dt
        if (b.y < -20) all[i] = make(h + 20)
        const x = b.x + Math.sin(now / 900 + b.p) * 6
        g.beginPath()
        g.arc(x, b.y, b.r, 0, 7)
        g.strokeStyle = gold ? 'rgba(255,207,122,.75)' : 'rgba(160,240,232,.34)'
        g.lineWidth = 1.2
        g.stroke()
        g.beginPath()
        g.arc(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.2, 0, 7)
        g.fillStyle = 'rgba(255,255,255,.45)'
        g.fill()
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
    }
  }, [density, gold])
  return <canvas className="bubbles" ref={ref} aria-hidden />
}
