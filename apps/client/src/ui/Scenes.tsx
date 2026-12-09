import { HAND_NAMES, evaluateBest } from '@depth/core'
import type { Card, PlayerView, SeatView, ValveResult, Verdict } from '@depth/core'
import { animate, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { play } from '../audio.ts'
import { percent, portrait } from '../chars.ts'
import { useStore } from '../store.ts'
import type { Snap } from '../store.ts'
import { Btn, Bubbles, CardFace, Countdown, Flip, cardName, seatName } from './bits.tsx'

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }

function useStage(steps: number[], speed: number, key: unknown): number {
  const [now, setNow] = useState({ key, stage: 0 })
  useEffect(() => {
    const timers = steps.map((ms, i) => setTimeout(() => setNow({ key, stage: i + 1 }), ms / speed))
    return () => timers.forEach(clearTimeout)
  }, [key])
  return now.key === key ? now.stage : 0
}

type LiarCall = Extract<Verdict, { kind: 'LIAR_CALL' }>
export function RevealScene({ verdict, name, rank, speed }: { verdict: LiarCall; name: (id: string) => string; rank: string; speed: number }) {
  const n = verdict.cards.length
  const stage = useStage([1000, ...verdict.cards.map((_, i) => 1500 + i * 550), 2000 + n * 550], speed, verdict.caller)
  const told = stage > n + 1
  useEffect(() => {
    if (stage >= 1 && stage <= n) play('flip')
  }, [stage])
  const loser = verdict.honest ? verdict.caller : verdict.accused
  return (
    <motion.div className="veil reveal" {...fade}>
      <motion.div className="stamp" initial={{ scale: 3.2, opacity: 0, rotate: -18 }} animate={{ scale: 1, opacity: 1, rotate: -5 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }}>LIAR!</motion.div>
      <p className="claim">{name(verdict.caller)} tố {name(verdict.accused)} khai <b>{n} lá {rank}</b></p>
      <div className={`evidence ${told ? (verdict.honest ? 'true' : 'lie') : ''}`}>
        {verdict.cards.map((c, i) => <div key={c.id} className="card"><Flip card={c} up={stage > i} /></div>)}
      </div>
      <div className="verdict" role="status">
        {told && (
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 16 }}>
            <h2 className={verdict.honest ? 'true' : 'lie'}>{verdict.honest ? 'Nói thật!' : 'Nói dối!'}</h2>
            <p>{verdict.black ? `Lá đen! ${name(verdict.accused)} an toàn, cả bàn còn lại xoay van` : `${name(loser)} phải xoay van`}</p>
          </motion.div>
        )}
      </div>
    </motion.div>
  )
}

export type ValveShow = { n: number; id: string; result: ValveResult; risk: number }
type ValvePending = { pending: string; risk: number }
const HOLD_MS = 900
const VALVE_STEPS = { dry: [1500, 3500], flood: [1500, 3500], saved: [1500, 2700, 3630, 6850] }
const BUBBLE_MS = [600, 110, 110, 110, 200, 260, 1300, 400, 200, 110, 110, 110, 140, 160, 200]

function GodBubble({ speed }: { speed: number }) {
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (frame === BUBBLE_MS.length) return
    const t = setTimeout(() => setFrame(frame + 1), BUBBLE_MS[frame]! / speed)
    return () => clearTimeout(t)
  }, [frame])
  if (frame === BUBBLE_MS.length) return null
  return <div className="god-bubble" style={{ backgroundPosition: `${(frame % 4) * 100 / 3}% ${Math.floor(frame / 4) * 100 / 3}%` }} />
}

export function ValveScene({ v, scene, speed, onDone }: { v: PlayerView; scene: ValveShow | ValvePending; speed: number; onDone: () => void }) {
  const showing = 'result' in scene
  const id = showing ? scene.id : scene.pending
  const p = v.players.find((x) => x.id === id)!
  const mine = id === v.me
  const key = showing ? scene.n : `wait-${id}`
  const steps = showing ? VALVE_STEPS[scene.result] : []
  const stage = useStage(steps, speed, key)
  const told = showing && stage >= 1
  const abyss = showing && scene.result === 'saved' && stage >= 2
  const saved = abyss && stage >= 3
  const flood = told && scene.result !== 'dry' && !saved

  useEffect(() => {
    if (showing && stage === 0) play('valve_turn')
    if (showing && stage === 1) play(scene.result === 'dry' ? 'valve_safe' : 'valve_flood')
    if (saved && stage === 3) play('god_save')
  }, [key, stage])
  useEffect(() => {
    if (v.mode === 'POKER' && scene.risk === 1) for (const art of ['whale', 'logo', 'bubble']) new Image().src = `art/god_${art}.jpg`
  }, [key])
  const finished = useRef<unknown>(null)
  useEffect(() => {
    if (showing && stage === steps.length && finished.current !== key) {
      finished.current = key
      onDone()
    }
  }, [stage, key])

  return (
    <motion.div className={`veil valve ${flood ? 'flood' : ''} ${saved ? 'saved' : ''}`} {...fade}>
      {(flood || saved) && <motion.div className="water" initial={{ y: '100%' }} animate={{ y: 0, opacity: saved ? 0 : 1 }} transition={{ duration: (saved ? 0.35 : 1.3) / speed, ease: 'easeOut' }} />}
      {saved && <motion.div className="rays" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 / speed }} />}
      {saved && <motion.img className="god-whale" src="art/god_whale.jpg" alt="" initial={{ opacity: 0, x: '-44%' }} animate={{ opacity: 1, x: '-58%' }} transition={{ opacity: { duration: 0.5 / speed }, x: { duration: 3.4 / speed, ease: 'easeOut' } }} />}
      <p className="who">{!abyss && <>{mine ? 'Bạn' : p.name} {told ? '' : 'vặn van'}</>}</p>
      <div className="helmet">
        <motion.img
          key={`${id}${flood}`} className="victim" alt="" src={portrait(p.character, flood ? 'ghost' : told && !saved ? 'laugh' : 'panic')}
          animate={told ? { x: 0, y: flood ? [0, -14, 0] : 0 } : { x: [0, -2, 2, -1, 0] }} transition={told ? { duration: 2 } : { repeat: Infinity, duration: 0.35 }}
        />
        {flood && <motion.img className="crack" src="art/icon_crack.png" alt="" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 0.9 }} transition={{ duration: 0.2 }} />}
        {abyss && <motion.div className="abyss" initial={{ opacity: 0 }} animate={{ opacity: saved ? 0 : 0.88 }} transition={{ duration: 0.3 / speed }} />}
        {abyss && <GodBubble speed={speed} />}
        {mine && !showing ? <HoldWheel /> : !abyss && (
          <motion.img className="wheel" src="art/icon_wheel.png" alt="" initial={false} animate={{ rotate: showing ? 270 : 0 }} transition={{ duration: 1.5 / speed, ease: [0.6, 0, 0.3, 1] }} />
        )}
      </div>
      <div className="verdict" role="status">
        {saved ? (
          <motion.div className="god-logo" initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 17 }}>
            <img src="art/god_logo.jpg" alt="GOD SAVE" />
            <p>{mine ? 'Bạn' : p.name} thoát chết trong gang tấc</p>
          </motion.div>
        ) : told
          ? <motion.h2 className={flood ? 'lie' : 'true'} initial={{ scale: 1.35, opacity: 0 }} animate={{ scale: 1, opacity: abyss ? 0 : 1 }}>{flood ? 'Ngập!' : 'Khô! Còn thở'}</motion.h2>
          : <p className="odds"><Odds key={id} risk={scene.risk} /> nguy cơ ngập</p>}
        {mine && !showing && <p className="hint">Giữ tay vặn để xoay van</p>}
      </div>
    </motion.div>
  )
}

function Odds({ risk }: { risk: number }) {
  const [shown, setShown] = useState(0)
  useEffect(() => animate(0, risk, { duration: 0.5, ease: 'easeOut', onUpdate: setShown }).stop, [risk])
  return <b>{percent(shown)}</b>
}

function HoldWheel() {
  const session = useStore((s) => s.session)!
  const myId = useStore((s) => s.snap!.view.me)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!held) return
    play('valve_turn')
    const t = setTimeout(() => session.send({ type: 'TURN_VALVE', playerId: myId }), HOLD_MS)
    return () => clearTimeout(t)
  }, [held])
  const release = (): void => setHeld(false)
  return (
    <button
      type="button" className={`wheel hold ${held ? 'held' : ''}`} aria-label="Giữ để vặn van" onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => setHeld(true)} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setHeld(true)} onKeyUp={release}
    >
      <svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="47" pathLength="100" style={{ transitionDuration: `${held ? HOLD_MS : 150}ms` }} /></svg>
      <img src="art/icon_wheel.png" alt="" draggable={false} style={{ transitionDuration: `${held ? HOLD_MS : 250}ms` }} />
    </button>
  )
}

export function SwapDialog({ me, board, snap }: { me: SeatView; board: Card[]; snap: Snap }) {
  const session = useStore((s) => s.session)!
  const [take, setTake] = useState<string | null>(null)
  const flopSeen = useStage([1300], 1, 'flop') === 1
  const offer = me.swapOffer ?? []
  const hand = me.hand ?? []
  const swap = (takeId: string, discardId: string): void => session.send({ type: 'SWAP', playerId: me.id, takeId, discardId })
  const drop = (c: Card, x: number, y: number): void => {
    const target = document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('[data-mine]')).find((el) => el)
    if (target) swap(c.id, target.dataset.mine!)
  }
  if (!flopSeen) return null
  return (
    <motion.div className="veil swap" {...fade}>
      <div className="swap-title">
        {snap.totalMs > 0 && <div className="clock"><Countdown endsAt={snap.endsAt} totalMs={snap.totalMs} /></div>}
        <div><h2>Đổi 1 lá</h2><p>{take ? 'Giờ chạm lá muốn bỏ' : 'Chạm 1 lá mới, hoặc kéo nó đè lên lá muốn bỏ'}</p></div>
      </div>
      <div className="flop" aria-label="Bài chung">
        {board.map((c) => <div key={c.id} className="card"><CardFace card={c} /></div>)}
      </div>
      <p className="muted">Lá mới</p>
      <div className="offer">
        {offer.map((c, i) => (
          <motion.button
            type="button" key={c.id} className={`card ${take === c.id ? 'picked' : ''}`} aria-label={`Lấy ${cardName(c)}`} aria-pressed={take === c.id}
            drag dragSnapToOrigin whileDrag={{ scale: 1.08, zIndex: 5 }} onDragEnd={(_, info) => drop(c, info.point.x - scrollX, info.point.y - scrollY)}
            onTap={() => setTake(c.id)} initial={{ y: -60, opacity: 0 }} animate={{ y: take === c.id ? -14 : 0, opacity: 1 }} transition={{ delay: take ? 0 : i * 0.12 }}
          >
            <CardFace card={c} />
          </motion.button>
        ))}
      </div>
      <p className="muted">Bài của bạn: {HAND_NAMES[evaluateBest([...hand, ...board]).category]}</p>
      <div className="offer">
        {hand.map((c) => (
          <button type="button" key={c.id} data-mine={c.id} className={`card ${take ? 'target' : ''}`} aria-label={`Bỏ ${cardName(c)}`} disabled={!take} onClick={() => take && swap(take, c.id)}>
            <CardFace card={c} />
          </button>
        ))}
      </div>
      <Btn tone="ghost" onClick={() => session.send({ type: 'SKIP_SWAP', playerId: me.id })}>Giữ bài, bỏ qua</Btn>
    </motion.div>
  )
}

export function MatchEnd({ v }: { v: PlayerView }) {
  const { session, quit, lobby, myId } = useStore()
  const winner = v.players.find((p) => p.id === v.winnerId)!
  const won = winner.id === v.me
  useEffect(() => play(won ? 'win' : 'valve_safe'), [])
  const guest = lobby !== null && lobby.hostId !== myId
  return (
    <motion.div className="veil match-end" {...fade}>
      <Bubbles density={60} gold />
      <motion.img className="victor" src={portrait(winner.character, 'laugh')} alt="" initial={{ y: 260, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 60, damping: 12 }} />
      <h2>{won ? (v.mode === 'HOLDEM' ? 'Bạn ôm hết chip!' : 'Bạn sống sót!') : `${seatName(winner)} thắng trận`}</h2>
      <table className="panel">
        <thead><tr><th>Người chơi</th>{v.mode === 'JQKA' ? <><th>Nói dối trót lọt</th><th>Tố đúng</th></> : v.mode === 'HOLDEM' ? <><th>Ép bỏ bài</th><th>Pot lớn nhất</th></> : <><th>Ép bỏ bài</th><th>Ống đã cược</th></>}</tr></thead>
        <tbody>
          {v.players.map((p) => (
            <tr key={p.id} className={p.id === winner.id ? 'first' : ''}>
              <td>{seatName(p)}</td>
              {v.mode === 'JQKA'
                ? <><td>{p.stats?.liesSurvived}/{p.stats?.lies}</td><td>{p.stats?.callsRight}/{p.stats?.calls}</td></>
                : <><td>{p.stats?.potsStolen}</td><td>{v.mode === 'HOLDEM' ? p.stats?.bestPot.toLocaleString('vi-VN') : p.stats?.tubesBet}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pair">
        <Btn tone="ghost" onClick={quit}>Về menu</Btn>
        <Btn className="xl" disabled={guest} onClick={() => session?.rematch()}>{guest ? 'Chờ chủ phòng' : 'Chơi lại'}</Btn>
      </div>
    </motion.div>
  )
}
