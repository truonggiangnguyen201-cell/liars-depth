import { HAND_NAMES, POKER_VALVES, START_CHIPS, evaluateBest, isLegalPlay, isHonestPlay, jqkaRisk, legalHoldemActions, legalPokerActions, mustCall, pokerRisk } from '@depth/core'
import type { Card, GameEvent, HoldemView, JqkaView, PlayerView, PokerView, SeatView } from '@depth/core'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { babble, play, setTension, silenceMusic } from '../audio.ts'
import { CHARACTERS, EMOTES, EMOTE_NAMES, percent, portrait, rankLabel } from '../chars.ts'
import type { Mood } from '../chars.ts'
import { useStore } from '../store.ts'
import type { Snap } from '../store.ts'
import { coachText } from '../tutorial.ts'
import { Btn, Bubbles, CardFace, Countdown, Flip, RULES, Sheet, SoundToggles, TurnBar, cardName, seatName } from './bits.tsx'
import { ChatBox } from './Chat.tsx'
import { MatchEnd, RevealScene, SwapDialog, ValveScene } from './Scenes.tsx'
import type { ValveShow } from './Scenes.tsx'

const nameOf = (v: PlayerView, id: string): string => {
  const p = v.players.find((x) => x.id === id)
  return id === v.me ? 'Bạn' : p ? seatName(p) : ''
}
const BET_TEXT = { CHECK: 'Check', CALL: 'Call', RAISE: 'Raise', ALL_IN: 'All-in!', FOLD: 'Fold' } as const
const chips = (n: number): string => n.toLocaleString('vi-VN')
const potOf = (v: PlayerView): number => v.players.reduce((sum, p) => sum + p.committed, 0)

function describe(v: PlayerView, e: GameEvent): string | null {
  switch (e.type) {
    case 'ROUND': return `Ván ${e.round}${e.tableRank ? `, lá bàn ${rankLabel(e.tableRank)}` : ''}${e.blinds ? `, blind ${chips(e.blinds[0])}/${chips(e.blinds[1])}` : ''}`
    case 'PLAY': return `${nameOf(v, e.by)} úp ${e.count} lá`
    case 'LIAR': return `${nameOf(v, e.by)} tố ${nameOf(v, e.target)}`
    case 'BET': return `${nameOf(v, e.by)}: ${BET_TEXT[e.move]} (${v.mode === 'HOLDEM' ? `${chips(e.total)} chip` : `${e.total} ống`})`
    case 'SWAP': return `${nameOf(v, e.by)} ${e.changed ? 'đã đổi bài' : 'giữ bài'}`
    case 'STREET': return { PREFLOP: '', FLOP: 'Lật Flop', TURN: 'Lật Turn', RIVER: 'Lật River' }[e.street]
    case 'VALVE': return `${nameOf(v, e.by)} ${{ dry: 'sống sót', flood: 'bị ngập', saved: 'được God Save cứu' }[e.result]}`
    case 'BUST': return `${nameOf(v, e.by)} hết chip`
    case 'REBUY': return `${nameOf(v, e.by)} lấy lại ${chips(START_CHIPS)} chip (lần ${e.buyIns})`
    case 'REBUY_WAIT': return 'Chờ người hết chip lấy lại chip'
    case 'WIN': return `${nameOf(v, e.by)} thắng trận`
    case 'VERDICT': return null
  }
}

function useNewEvents(view: PlayerView, onEvent: (e: GameEvent) => void): void {
  const seen = useRef(view.log.at(-1)?.type === 'ROUND' ? (view.log.at(-1)?.n ?? 0) - 1 : (view.log.at(-1)?.n ?? -1))
  useEffect(() => {
    const last = view.log.at(-1)?.n ?? -1
    if (last < seen.current) seen.current = -1
    for (const e of view.log) if (e.n > seen.current) onEvent(e)
    seen.current = last
  }, [view.log])
}

function soundFor(v: PlayerView, e: GameEvent): void {
  const voice = (id: string): void => {
    const p = v.players.find((x) => x.id === id)
    if (p && id !== v.me) babble(CHARACTERS[p.character].pitch)
  }
  if (e.type === 'ROUND') play('deal')
  if (e.type === 'PLAY') play('place')
  if (e.type === 'BET') play(e.move === 'FOLD' ? 'place' : 'bet')
  if (e.type === 'STREET') play('flip')
  if (e.type === 'LIAR') play('liar')
  if (e.type === 'PLAY' || e.type === 'BET') voice(e.by)
}

function moodOf(v: PlayerView, p: SeatView): Mood {
  if (!p.alive) return 'ghost'
  const won = v.verdict && 'winners' in v.verdict && v.verdict.winners.includes(p.id)
  if (won || v.winnerId === p.id) return 'laugh'
  if (v.phase === 'PENALTY' && v.penalties.some((x) => x.playerId === p.id && !x.result)) return 'panic'
  if (v.phase === 'ROUND_END' && v.penalties.some((x) => x.playerId === p.id)) return 'calm'
  const tells: Mood[] = ['calm', 'wary', 'calm', 'laugh', 'calm', 'wary', 'panic']
  return tells[((v.log.at(-1)?.n ?? 0) * 3 + p.name.length * 5 + v.round) % tells.length]!
}

function Valves({ v, p }: { v: PlayerView; p: SeatView }) {
  const jqka = v.mode === 'JQKA'
  const size = jqka ? 6 : POKER_VALVES
  const used = jqka ? p.valvesTurned : p.committed
  return (
    <span className={`valves ${jqka ? 'turned' : 'tubes'}`} aria-label={jqka ? `Đã xoay ${used} trên 6 van` : `Đã cược ${used} trên 8 ống`}>
      {Array.from({ length: size }, (_, i) => <i key={i} className={i < used ? 'on' : ''} />)}
    </span>
  )
}

const riskTone = (r: number): string => (r >= 0.5 ? 'high' : r >= 0.25 ? 'mid' : 'low')

function Standing({ v, p }: { v: PlayerView; p: SeatView }) {
  if (v.mode !== 'HOLDEM') return p.alive ? <><Valves v={v} p={p} /><em className={riskTone(p.risk)}>{percent(p.risk)} ngập</em></> : <em className="gone">Đã ngập</em>
  if (!p.alive) return <em className="gone">Hết chip</em>
  const status = p.folded ? 'Bỏ bài' : p.chips === 0 ? 'All-in' : p.committed > 0 ? `Cược ${chips(p.committed)}` : ''
  return <><span className="purse">{chips(p.chips)}</span><em className={p.chips === 0 && !p.folded ? 'high' : 'low'}>{status || '\u00a0'}</em></>
}

type Speech = { n: number; text: string; chat?: boolean }

function Said({ speech }: { speech: Speech | undefined }) {
  return (
    <AnimatePresence>
      {speech && <motion.q key={speech.n} className={speech.chat ? 'chat-line' : ''} initial={{ opacity: 0, y: 8, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}>{speech.text}</motion.q>}
    </AnimatePresence>
  )
}

function Seat({ v, p, snap, turn, speech, away }: { v: PlayerView; p: SeatView; snap: Snap; turn: boolean; speech: Speech | undefined; away: boolean }) {
  const emote = useStore((s) => s.emotes[p.id])
  const best = v.verdict?.kind === 'SHOWDOWN' ? v.verdict.hands.find((h) => h.id === p.id) : undefined
  const mood = moodOf(v, p)
  return (
    <article className={`seat ${turn ? 'turn' : ''} ${p.folded && p.alive ? 'folded' : ''} ${p.alive ? '' : 'dead'}`} style={{ '--tint': CHARACTERS[p.character].color } as React.CSSProperties}>
      <div className="bust">
        <span className="porthole" />
        {turn && <Countdown endsAt={snap.endsAt} totalMs={snap.totalMs} quiet />}
        <motion.img key={mood} src={portrait(p.character, mood)} alt="" initial={{ scale: 0.95 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }} />
        <Said speech={speech} />
        {emote && <motion.img key={`e${emote.n}`} className="emote" src={`art/icon_${emote.kind}.png`} alt={EMOTE_NAMES[emote.kind]} initial={{ scale: 0, opacity: 1 }} animate={{ scale: [0, 1.2, 1, 1], opacity: [1, 1, 1, 0] }} transition={{ duration: 2.4, times: [0, 0.12, 0.2, 1] }} />}
      </div>
      <div className="plate">
        <b>{seatName(p)}</b>
        {away && <small className="away-tag">Vắng</small>}
        <Standing v={v} p={p} />
      </div>
      {v.mode === 'HOLDEM' && v.players[v.dealerIndex]?.id === p.id && <i className="dealer" aria-label="Nhà cái">D</i>}
      {p.hand && p.hand.length > 0 && (p.alive || v.phase === 'SHOWDOWN') ? (
        <div className="shown">
          <div className={`mini-hand ${v.mode === 'JQKA' ? 'tall' : ''}`}>
            {p.hand.map((c, i) => <div key={c.id} className={`card ${best ? (best.best.includes(c.id) ? 'best' : 'dim') : ''}`}><Flip card={c} up delay={i * 0.15} /></div>)}
          </div>
          {best && <span className="hand-name">{HAND_NAMES[best.category]}</span>}
        </div>
      ) : (
        p.alive && !p.folded && <span className="backs" aria-label={`Còn ${p.handCount} lá`}>{p.handCount}</span>
      )}
    </article>
  )
}

function JqkaCenter({ v }: { v: JqkaView }) {
  const last = v.plays.at(-1)
  const cards = v.plays.flatMap((p, i) => Array.from({ length: p.count }, (_, k) => ({ by: p.by, key: `${v.round}-${i}-${k}`, fresh: i === v.plays.length - 1 })))
  return (
    <div className="center jqka">
      <motion.figure key={v.round} className="table-rank" initial={{ rotateY: 180, scale: 0.6 }} animate={{ rotateY: 0, scale: 1 }} transition={{ duration: 0.7, delay: 0.5 }}>
        <div className="card"><CardFace card={{ id: 'table', rank: v.tableRank }} /></div>
        <figcaption>Lá bàn <b>{rankLabel(v.tableRank)}</b></figcaption>
      </motion.figure>
      <figure className="pile">
        <div className="stack">
          {cards.map((c, i) => (
            <motion.div key={c.key} className={`card ${c.fresh ? 'fresh' : ''}`} initial={{ y: c.by === v.me ? 260 : -200, opacity: 0, rotate: 0 }} animate={{ y: 0, opacity: 1, rotate: ((i * 47) % 50) - 25, x: ((i * 31) % 34) - 17 }} transition={{ type: 'spring', stiffness: 210, damping: 22, delay: 0.04 * (i % 3) }}>
              <div className="face back" />
            </motion.div>
          ))}
        </div>
        <figcaption>{last ? <>{nameOf(v, last.by)} khai <b>{last.count} lá {rankLabel(v.tableRank)}</b></> : 'Chưa ai úp bài'}</figcaption>
      </figure>
    </div>
  )
}

function PokerCenter({ v }: { v: PokerView | HoldemView }) {
  const win = v.verdict && 'winners' in v.verdict ? v.verdict : undefined
  const holdem = v.mode === 'HOLDEM'
  const best = win?.kind === 'SHOWDOWN' ? win.hands.find((h) => h.id === win.winners[0]) : undefined
  return (
    <div className="center poker">
      <div className="board">
        {Array.from({ length: 5 }, (_, i) => {
          const c = v.board[i]
          return <div key={`${v.round}-${i}`} className={`card ${c ? (best ? (best.best.includes(c.id) ? 'best' : 'dim') : '') : 'slot'}`}>{c && <Flip card={c} up delay={(i < 3 ? i : i - 3) * 0.22} />}</div>
        })}
      </div>
      <p className="bet-line">
        {win
          ? <><b>{win.winners.map((id) => nameOf(v, id)).join(', ')}</b> {holdem && win.won ? `ăn ${chips(win.won[win.winners[0]!] ?? 0)} chip` : 'thắng ván'}{best ? `: ${HAND_NAMES[best.category]}` : ', mọi người đã bỏ bài'}</>
          : holdem ? <>Pot <b>{chips(potOf(v))}</b> · Blind {chips(v.blinds[0])}/{chips(v.blinds[1])}</> : <>Mức cược: <b>{v.currentBet} ống</b></>}
      </p>
    </div>
  )
}

function Hand({ cards, tall, picked, locked, truth, onPick, best, round }: { cards: Card[]; tall: boolean; round: number; picked?: string[]; locked?: (c: Card) => boolean; truth?: (c: Card) => boolean; onPick?: ((c: Card) => void) | undefined; best?: string[] | undefined }) {
  return (
    <div className={`hand ${tall ? 'tall' : ''}`}>
      <AnimatePresence mode="popLayout">
        {cards.map((c, i) => {
          const on = picked?.includes(c.id) ?? false
          const off = !on && (locked?.(c) ?? false)
          const mid = i - (cards.length - 1) / 2
          return (
            <motion.button
              type="button" layout key={`${round}${c.id}`} className={`card ${on ? 'picked' : ''} ${off ? 'locked' : ''} ${truth?.(c) ? 'truth' : ''} ${best ? (best.includes(c.id) ? 'best' : 'dim') : ''}`}
              aria-label={cardName(c)} aria-pressed={on} disabled={!onPick || off} onClick={() => onPick?.(c)}
              initial={{ y: -320, x: -mid * 60, opacity: 0, rotate: 30 }} animate={{ y: on ? -26 : Math.abs(mid) * 5, x: 0, opacity: 1, rotate: on ? 0 : mid * 4 }} whileHover={onPick && !off && !on ? { y: -12, scale: 1.05, transition: { duration: 0.15 } } : {}}
              exit={{ y: -240, opacity: 0, scale: 0.7, transition: { duration: 0.25 } }} transition={{ type: 'spring', stiffness: 330, damping: 27, delay: on ? 0 : i * 0.03 }}
            >
              <CardFace card={c} />
            </motion.button>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

function JqkaControls({ v, me, myTurn }: { v: JqkaView; me: SeatView; myTurn: boolean }) {
  const session = useStore((s) => s.session)!
  const [picked, setPicked] = useState<string[]>([])
  const order = (c: Card): number => (c.rank === 'JOKER' ? 98 : c.rank === v.tableRank ? 99 : c.rank)
  const hand = (me.hand ?? []).toSorted((a, b) => order(b) - order(a))
  const chosen = hand.filter((c) => picked.includes(c.id))
  const last = v.plays.at(-1)
  const forced = mustCall(v.players.map((p) => ({ alive: p.alive, cards: p.handCount })), last !== undefined)
  const canPlay = myTurn && !forced
  useEffect(() => setPicked([]), [v.round, session])
  const toggle = (c: Card): void => {
    play('tap')
    setPicked((now) => (now.includes(c.id) ? now.filter((x) => x !== c.id) : [...now, c.id]))
  }
  const honest = chosen.length > 0 && isHonestPlay(chosen, v.tableRank)
  return (
    <>
      <Hand round={v.round} cards={hand} tall picked={picked} onPick={me.alive && v.phase === 'TURN' && !forced ? toggle : undefined} locked={(c) => !isLegalPlay([...chosen, c])} truth={me.alive ? (c) => isHonestPlay([c], v.tableRank) : undefined} />
      <div className="actions jqka">
        <Btn
          className="play-btn" disabled={!canPlay || chosen.length === 0}
          onClick={() => {
            session.send({ type: 'PLAY', playerId: v.me, cardIds: chosen.map((c) => c.id) })
            setPicked([])
          }}
        >
          {chosen.length > 0 ? `Khai ${chosen.length} lá ${rankLabel(v.tableRank)}` : canPlay ? 'Chọn 1–3 lá' : forced ? 'Phải tố' : 'Chờ lượt'}
          {chosen.length > 0 && <small className={honest ? 'true' : 'lie'}>{honest ? 'Nói thật' : 'Nói dối'}</small>}
        </Btn>
        <button type="button" className={`liar ${forced && myTurn ? 'forced' : ''}`} disabled={!myTurn || !last} onClick={() => session.send({ type: 'CALL_LIAR', playerId: v.me })}>
          LIAR!<small>{!last ? 'Chưa ai úp bài' : !myTurn ? 'Chờ lượt bạn' : `Tố ${nameOf(v, last.by)}`}</small>
        </button>
      </div>
    </>
  )
}

function PokerControls({ v, me, myTurn }: { v: PokerView; me: SeatView; myTurn: boolean }) {
  const session = useStore((s) => s.session)!
  const [sure, setSure] = useState(false)
  useEffect(() => setSure(false), [v.turnIndex, v.street, v.round])
  const settled = useSettled([v.street, v.round, v.phase])
  const legal = legalPokerActions(v, v.me)
  const id = { playerId: v.me }
  const bet = (n: number): string => percent(pokerRisk(n))
  return (
    <>
      <HandBox v={v} me={me} />
      <div className="actions poker" inert={!settled}>
        <p className="risk-line">Nếu thua bây giờ: <b className={riskTone(me.risk)}>{percent(me.risk)} ngập</b></p>
        <div className="raises">
          {([1, 2, 3] as const).map((n) => (
            <Btn key={n} tone="brass" aria-label={`Raise thêm ${n}`} disabled={!legal.raise.includes(n)} onClick={() => session.send({ type: 'RAISE', ...id, amount: n })}>+{n}<small>{v.currentBet + n <= POKER_VALVES ? bet(v.currentBet + n) : '-'}</small></Btn>
          ))}
          <Btn tone="coral" disabled={!legal.allIn} onClick={() => (sure ? session.send({ type: 'ALL_IN', ...id }) : setSure(true))}>{sure ? 'Chắc chưa?' : 'All-in'}<small>100%</small></Btn>
        </div>
        <div className="main-row">
          <Btn tone="ghost" disabled={!myTurn} onClick={() => session.send({ type: 'FOLD', ...id })}>Fold<small>giữ {bet(me.committed)}</small></Btn>
          {legal.call > 0
            ? <Btn tone="teal" className="grow" onClick={() => session.send({ type: 'CALL', ...id })}>Call +{legal.call}<small>lên {bet(v.currentBet)}</small></Btn>
            : <Btn tone="teal" className="grow" disabled={!legal.check} onClick={() => session.send({ type: 'CHECK', ...id })}>Check<small>giữ {bet(me.committed)}</small></Btn>}
        </div>
      </div>
    </>
  )
}

function HandBox({ v, me }: { v: PokerView | HoldemView; me: SeatView }) {
  const hand = me.hand ?? []
  const mine = v.verdict?.kind === 'SHOWDOWN' ? v.verdict.hands.find((h) => h.id === v.me) : undefined
  const pair = hand[0]?.rank === hand[1]?.rank
  const strength = v.board.length >= 3 && hand.length === 2 ? HAND_NAMES[evaluateBest([...hand, ...v.board]).category] : pair ? HAND_NAMES[1] : HAND_NAMES[0]
  return (
    <div className="hand-box">
      <Hand round={v.round} cards={hand} tall={false} best={mine?.best} />
      {me.alive && hand.length > 0 && <span className="hand-name">{me.folded ? 'Đã bỏ bài' : strength}</span>}
    </div>
  )
}

function useSettled(keys: unknown[]): boolean {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    setSettled(false)
    const t = setTimeout(() => setSettled(true), 350)
    return () => clearTimeout(t)
  }, keys)
  return settled
}

function RebuyBar({ v }: { v: HoldemView }) {
  const session = useStore((s) => s.session)!
  return (
    <div className="actions rebuy">
      <p className="risk-line">{v.waiting ? 'Bàn đang chờ bạn lấy lại chip' : 'Lấy lại chip để vào từ ván sau'}</p>
      <Btn tone="brass" className="xl" onClick={() => session.send({ type: 'REBUY', playerId: v.me })}>Lấy lại {chips(START_CHIPS)} chip</Btn>
    </div>
  )
}

function HoldemControls({ v, me, myTurn }: { v: HoldemView; me: SeatView; myTurn: boolean }) {
  const session = useStore((s) => s.session)!
  const [sure, setSure] = useState(false)
  useEffect(() => setSure(false), [v.turnIndex, v.street, v.round])
  const settled = useSettled([v.street, v.round, v.phase])
  const legal = legalHoldemActions(v, v.me)
  const id = { playerId: v.me }
  const pot = potOf(v)
  const sizes = [
    { name: 'Tối thiểu', total: legal.minRaise },
    { name: '½ pot', total: v.currentBet + Math.round((pot + legal.call) / 2) },
    { name: 'Pot', total: v.currentBet + pot + legal.call },
  ].map((x) => ({ ...x, total: Math.max(legal.minRaise, x.total) })).filter((x, i, all) => legal.maxRaise > 0 && x.total < legal.maxRaise && all.findIndex((y) => y.total === x.total) === i)
  return (
    <>
      <HandBox v={v} me={me} />
      <div className="actions poker" inert={!settled}>
        <p className="risk-line">Bạn có <b>{chips(me.chips)}</b> chip{me.committed > 0 && <>, đã cược {chips(me.committed)}</>}</p>
        <div className="raises">
          {sizes.map((x) => (
            <Btn key={x.name} tone="brass" aria-label={`Raise lên ${x.total}`} onClick={() => session.send({ type: 'RAISE_TO', ...id, total: x.total })}>{chips(x.total)}<small>{x.name}</small></Btn>
          ))}
          <Btn tone="coral" disabled={!legal.allIn} onClick={() => (sure ? session.send({ type: 'ALL_IN', ...id }) : setSure(true))}>{sure ? 'Chắc chưa?' : 'All-in'}<small>{chips(me.chips + me.committed)}</small></Btn>
        </div>
        <div className="main-row">
          <Btn tone="ghost" disabled={!myTurn} onClick={() => session.send({ type: 'FOLD', ...id })}>Fold<small>mất {chips(me.committed)}</small></Btn>
          {legal.call > 0
            ? <Btn tone="teal" className="grow" onClick={() => session.send({ type: 'CALL', ...id })}>Call {chips(legal.call)}<small>{legal.call === me.chips ? 'all-in' : `pot ${chips(pot + legal.call)}`}</small></Btn>
            : <Btn tone="teal" className="grow" disabled={!legal.check} onClick={() => session.send({ type: 'CHECK', ...id })}>Check<small>không cược thêm</small></Btn>}
        </div>
      </div>
    </>
  )
}

function valveShow(v: PlayerView, e: Extract<GameEvent, { type: 'VALVE' }>): ValveShow {
  const pen = v.penalties.findLast((x) => x.playerId === e.by && x.result)
  const p = v.players.find((x) => x.id === e.by)!
  const risk = v.mode === 'JQKA' ? jqkaRisk({ valvesTurned: p.valvesTurned - 1 }) : pokerRisk(pen?.tubes ?? p.committed)
  return { n: e.n, id: e.by, result: e.result, risk }
}

export function TableScreen({ snap }: { snap: Snap }) {
  const { session, tutorial, notice, quit, speed, emotes } = useStore()
  const view = snap.view
  const [shows, setShows] = useState<ValveShow[]>([])
  const last = view.log.at(-1)?.n ?? -1
  const [queued, setQueued] = useState(last)
  // Set during render, not in an effect: an effect would show the result for one frame before its scene.
  if (last !== queued) {
    const from = last < queued ? -1 : queued
    setQueued(last)
    setShows([...shows, ...view.log.flatMap((e) => (e.type === 'VALVE' && e.n > from ? [valveShow(view, e)] : [])).slice(-1)])
  }
  const [menu, setMenu] = useState(false)
  const [emoting, setEmoting] = useState(false)
  const [speech, setSpeech] = useState<Record<string, Speech>>({})
  const say = (by: string, line: Speech, ms: number): void => {
    setSpeech((s) => ({ ...s, [by]: line }))
    setTimeout(() => setSpeech((s) => (s[by]?.n === line.n ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== by)) : s)), ms)
  }
  const lastChat = useStore((s) => s.chat.at(-1))
  const lobby = useStore((s) => s.lobby)
  const away = new Set(lobby?.started ? lobby.seats.filter((x) => !x.online).map((x) => x.id) : [])

  useNewEvents(view, (e) => {
    soundFor(view, e)
    const text = e.type === 'PLAY' && view.mode === 'JQKA' ? `${e.count} lá ${rankLabel(view.tableRank)}!` : e.type === 'BET' ? (e.move === 'RAISE' ? `Raise lên ${e.total}` : BET_TEXT[e.move]) : null
    if (text && 'by' in e) say(e.by, { n: e.n, text }, 2600)
  })
  useEffect(() => {
    if (lastChat) say(lastChat.id, { n: -lastChat.n, text: lastChat.text, chat: true }, 4500)
  }, [lastChat?.n])

  const hidden = new Set(shows.map((x) => x.id))
  const v: PlayerView = {
    ...view,
    winnerId: shows.length > 0 ? undefined : view.winnerId,
    players: view.players.map((p) => (hidden.has(p.id) ? { ...p, alive: true, valvesTurned: view.mode === 'JQKA' ? p.valvesTurned - 1 : p.valvesTurned, risk: view.mode === 'JQKA' ? jqkaRisk({ valvesTurned: p.valvesTurned - 1 }) : p.risk } : p)),
  }
  const at = v.players.findIndex((p) => p.id === v.me)
  const me = v.players[at]!
  const others = v.players.map((_, k) => v.players[(at + 1 + k) % v.players.length]!).slice(0, -1)
  const acting = v.phase === 'TURN' || v.phase === 'BETTING'
  const myTurn = acting && v.turnIndex === at && me.alive
  const pending = v.phase === 'PENALTY' ? v.penalties[v.penaltyIndex] : undefined
  const scene = shows[0] ?? (pending ? { pending: pending.playerId, risk: v.mode === 'JQKA' ? v.players.find((p) => p.id === pending.playerId)!.risk : pokerRisk(pending.tubes) } : undefined)
  const inScene = scene !== undefined
  const aliveCount = v.players.filter((p) => p.alive).length
  const done = view.phase === 'MATCH_END' && shows.length === 0
  const lesson = tutorial && shows.length === 0 && (view.phase === 'ROUND_END' || done)

  useEffect(() => silenceMusic(inScene), [inScene])
  useEffect(() => setTension(aliveCount === 2 && v.players.length > 2), [aliveCount, v.players.length])
  useEffect(() => () => {
    silenceMusic(false)
    setTension(false)
  }, [])
  useEffect(() => {
    if (myTurn) play('turn')
  }, [myTurn, v.round])

  const coach = tutorial && !inScene ? coachText(v) : null
  const waiting = v.mode === 'HOLDEM' && v.waiting
  const rebuy = v.mode === 'HOLDEM' && !me.alive && view.phase !== 'MATCH_END'
  const status = !me.alive ? (v.mode === 'HOLDEM' ? 'Bạn đã hết chip' : 'Bạn đã ngập. Bóng ma thấy hết bài của mọi người.')
    : waiting ? 'Chờ người hết chip lấy lại chip'
    : myTurn ? 'Lượt của bạn'
    : acting ? `${seatName(v.players[v.turnIndex]!)} đang nghĩ`
    : v.phase === 'SWAP' ? (me.swap === 'none' && !me.folded ? 'Đổi 1 lá' : 'Chờ mọi người đổi bài') : ''
  const feed = v.log.filter((e) => !(e.type === 'VALVE' && shows.some((x) => x.n === e.n)) && !(e.type === 'WIN' && shows.length > 0)).map((e) => ({ n: e.n, text: describe(v, e) })).filter((e) => e.text).slice(-4)

  return (
    <main className={`table ${v.mode.toLowerCase()} ${myTurn ? 'my-turn' : ''}`}>
      <div className="scene" aria-hidden />
      <Bubbles density={18} />
      <header className="hud">
        <p><b>Ván {v.round}</b></p>
        <p className={`status ${myTurn ? 'me' : ''}`} role="status">{notice || status}</p>
        <div>
          {!me.alive && session?.fast && speed === 1 && !done && <Btn tone="teal" onClick={session.fast}>Tua nhanh</Btn>}
          <button type="button" className="icon-btn" aria-label="Menu" onClick={() => setMenu(true)}><img src="art/icon_gear.png" alt="" /></button>
        </div>
      </header>
      <ol className="feed" aria-label="Diễn biến">{feed.map((e) => <li key={e.n}>{e.text}</li>)}</ol>
      <section className={`rivals n${others.length}`}>
        {others.map((p) => <Seat key={p.id} v={v} p={p} snap={snap} turn={acting && v.players[v.turnIndex]!.id === p.id} speech={speech[p.id]} away={away.has(p.id)} />)}
      </section>
      {v.mode === 'JQKA' ? <JqkaCenter v={v} /> : <PokerCenter v={v} />}
      <section className={`dock ${myTurn ? 'turn' : ''}`}>
        {(myTurn || waiting) && <TurnBar endsAt={snap.endsAt} totalMs={snap.totalMs} />}
        <div className="my-plate">
          <div className="bust">
            {myTurn && <Countdown endsAt={snap.endsAt} totalMs={snap.totalMs} />}
            <img src={portrait(me.character, me.alive ? 'calm' : 'ghost')} alt="" />
            <Said speech={speech[me.id]} />
            {v.mode === 'HOLDEM' && v.dealerIndex === at && <i className="dealer" aria-label="Nhà cái">D</i>}
            {emotes[me.id] && <motion.img key={emotes[me.id]!.n} className="emote" src={`art/icon_${emotes[me.id]!.kind}.png`} alt="" initial={{ scale: 0 }} animate={{ scale: [0, 1.2, 1, 1], opacity: [1, 1, 1, 0] }} transition={{ duration: 2.4 }} />}
          </div>
          <div className="plate">
            <b>{seatName(me)}</b>
            <Standing v={v} p={me} />
          </div>
          <div className="emote-box">
            <button type="button" className="icon-btn" aria-label="Biểu cảm" aria-expanded={emoting} onClick={() => setEmoting(!emoting)}><img src="art/icon_emote_smug.png" alt="" /></button>
            {emoting && (
              <div className="emotes">
                {EMOTES.map((k) => <button key={k} type="button" className="icon-btn" aria-label={EMOTE_NAMES[k]} onClick={() => { session?.emote(k); setEmoting(false) }}><img src={`art/icon_${k}.png`} alt="" /></button>)}
              </div>
            )}
          </div>
          {session?.chat && <ChatBox v={v} send={session.chat} />}
        </div>
        {rebuy ? <RebuyBar v={v} /> : v.mode === 'JQKA' ? <JqkaControls v={v} me={me} myTurn={myTurn} /> : v.mode === 'HOLDEM' ? <HoldemControls v={v} me={me} myTurn={myTurn} /> : <PokerControls v={v} me={me} myTurn={myTurn} />}
      </section>
      {myTurn && !inScene && !coach && <motion.p key={`turn-${v.round}-${last}`} className="turn-flash" aria-hidden initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: [0, 1, 1, 0], scale: [1.4, 1, 1, 0.96] }} transition={{ duration: 1.3, times: [0, 0.15, 0.75, 1] }}>Lượt của bạn</motion.p>}
      {coach && <motion.aside key={coach} className="coach" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><img src={portrait('hermie', 'calm')} alt="" /><p>{coach}</p></motion.aside>}
      <AnimatePresence>
        {v.mode === 'JQKA' && v.phase === 'REVEAL' && v.verdict?.kind === 'LIAR_CALL' && <RevealScene key="reveal" verdict={v.verdict} name={(id) => nameOf(v, id)} rank={rankLabel(v.tableRank)} speed={speed} />}
        {v.mode === 'POKER' && v.phase === 'SWAP' && me.alive && !me.folded && me.swap === 'none' && <SwapDialog key="swap" me={me} board={v.board} snap={snap} />}
        {scene && <ValveScene key="valve" v={v} scene={scene} speed={speed} onDone={() => setShows((q) => q.slice(1))} />}
        {lesson && (
          <motion.div key="lesson" className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="panel sheet">
              <h2>Bạn đã nắm luật</h2>
              <p>{v.mode === 'JQKA' ? 'Nói dối khi cần, tố khi số lá khó tin. Bộ bài mỗi ván có 1 lá đen cùng loại lá bàn, ván này là K đen. Đánh nó mà bị tố thì cả bàn xoay van, trừ bạn.' : 'Cược cao để ép người khác bỏ bài, và luôn nhìn % ngập trước khi theo. Có người All-in trước khi lật 3 lá đầu thì không ai được đổi bài.'}</p>
              <Btn className="xl" onClick={() => session?.rematch()}>Chơi trận thật</Btn>
              <Btn tone="ghost" onClick={quit}>Về menu</Btn>
            </div>
          </motion.div>
        )}
        {done && !tutorial && <MatchEnd key="end" v={v} />}
        {menu && (
          <Sheet key="menu" title="Luật chơi" onClose={() => setMenu(false)}>
            <ol className="rules">{RULES[v.mode].map((r) => <li key={r}>{r}</li>)}</ol>
            <SoundToggles />
            <Btn tone="coral" onClick={quit}>Rời bàn</Btn>
          </Sheet>
        )}
      </AnimatePresence>
    </main>
  )
}
