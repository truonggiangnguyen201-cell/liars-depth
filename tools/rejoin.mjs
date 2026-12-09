// Online Hold'em at 9 seats: chat, an away seat, rejoin by key and by name, and the room closing when no human is left.
// Usage: node tools/rejoin.mjs <shots folder> [url]. Needs `npm run build` and `npm run server`.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const [shots = 'shots', url = 'http://localhost:2567/'] = process.argv.slice(2)
mkdirSync(shots, { recursive: true })
const cli = join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm/node_modules/agent-browser/bin/agent-browser.js')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const started = Date.now()
const say = (...x) => console.log(`${Math.round((Date.now() - started) / 1000)} s`, ...x)
let failures = 0
const check = (ok, what, extra = '') => {
  if (!ok) failures++
  say(ok ? 'PASS' : 'FAIL', what, extra)
}

function browser(name) {
  const ab = (...args) => execFileSync(process.execPath, [cli, '--session', `rejoin-${name}`, '--args', '--mute-audio', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const js = (code) => {
    const out = JSON.parse(ab('eval', code, '--json'))
    return out.data?.result ?? out.result
  }
  return { name, ab, js, shot: (s) => ab('screenshot', join(shots, `rejoin-${name}-${s}.png`)) }
}
const look = `({ table: !!document.querySelector('.table'), room: document.querySelector('.room-code')?.textContent, status: document.querySelector('.status')?.textContent, notice: document.querySelector('.notice')?.textContent,
  me: document.querySelector('.my-plate b')?.textContent, purse: document.querySelector('.my-plate .purse')?.textContent, names: [...document.querySelectorAll('.rivals .plate b')].map((e) => e.textContent),
  away: [...document.querySelectorAll('.rivals .seat')].filter((s) => s.querySelector('.away-tag')).map((s) => s.querySelector('.plate b').textContent),
  bubbles: [...document.querySelectorAll('q.chat-line')].map((e) => e.textContent), unread: document.querySelector('.chat-toggle .unread')?.textContent, history: [...document.querySelectorAll('.chat li:not(.muted)')].map((e) => e.textContent),
  offscreen: [...document.querySelectorAll('.seat, .dock, .chat')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 }).length })`

const until = async (what, b, test, ms = 20_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(300)) {
    const p = b.js(look)
    if (test(p)) return check(true, what), p
  }
  const p = b.js(look)
  check(false, what, JSON.stringify(p))
  return p
}

async function enter(b, name, viewport = ['1440', '900']) {
  b.ab('set', 'viewport', ...viewport)
  b.ab('open', url)
  await wait(1000)
  b.ab('click', '.title .btn.xl')
  await wait(400)
  b.ab('find', 'text', 'Chơi online', 'click')
  await wait(400)
  b.ab('fill', '.setup .field input:not(.code)', name)
}
async function joinCode(b, code) {
  b.ab('fill', 'input.code', code)
  b.ab('click', '.setup .btn.teal')
  await wait(1500)
}

const host = browser('host')
const guest = browser('guest')
const other = browser('other')
const late = browser('late')
const lateHost = browser('late-host')
try {
  await enter(host, 'An')
  await enter(guest, 'Binh', ['390', '844'])
  host.ab('click', '.setup .btn.xl')
  const { room } = await until('room created', host, (p) => p.room)
  await joinCode(guest, room)
  host.ab('find', 'text', "Hold'em", 'click')
  await wait(300)
  host.ab('click', '.setup .choice:nth-of-type(2) button:nth-of-type(8)')
  await wait(500)
  host.ab('click', '.setup .btn.xl')
  const a = await until('host sees 9 seats', host, (p) => p.table && p.names.length === 8)
  const g = await until('guest sees 9 seats on a phone', guest, (p) => p.table && p.names.length === 8)
  check(a.offscreen === 0 && g.offscreen === 0, 'no seat or dock off screen', `${a.offscreen}/${g.offscreen}`)
  host.shot('9-seats')
  guest.shot('9-seats-phone')

  guest.ab('click', '.chat-toggle')
  guest.ab('fill', '.chat input', 'xin chao ca ban')
  guest.ab('press', 'Enter')
  await until('host sees the chat bubble over Binh', host, (p) => p.bubbles.includes('xin chao ca ban'), 5000)
  await until('host sees an unread badge', host, (p) => p.unread === '1', 3000)
  host.ab('click', '.chat-toggle')
  await until('host sees the line in the chat history', host, (p) => p.history.some((x) => x.includes('Binh') && x.includes('xin chao ca ban')), 3000)
  host.ab('click', '.chat .quick button')
  await until('the guest sees the quick phrase', guest, (p) => p.history.some((x) => x.includes('Tố đi!')), 5000)
  host.shot('chat')
  guest.shot('chat-phone')
  host.ab('click', '.chat .close')
  guest.ab('click', '.chat .close')

  guest.ab('click', '.hud .icon-btn')
  await wait(400)
  guest.ab('find', 'text', 'Rời bàn', 'click')
  const left = await until('host sees Binh away', host, (p) => p.away.includes('Binh'), 5000)
  host.js(`(window.__st = [], new MutationObserver(() => window.__st.push([performance.now(), document.querySelector('.status')?.textContent])).observe(document.querySelector('.hud'), { subtree: true, childList: true, characterData: true }), true)`)
  await wait(30_000)
  const st = host.js('window.__st')
  const spans = st.flatMap(([at, text], i) => (text === 'Binh đang nghĩ' && st[i + 1] ? [Math.round(st[i + 1][0] - at)] : []))
  const longest = Math.max(0, ...spans)
  say('Binh turns while away (ms):', JSON.stringify(spans), 'statuses seen:', [...new Set(st.map((x) => x[1]))].slice(0, 8).join(' | '))
  check(longest > 0 && longest < 3500, 'the away seat checks or folds by itself fast', `${longest} ms`)
  say('host view while Binh is away:', JSON.stringify(left.away))

  guest.ab('find', 'text', 'Chơi online', 'click')
  await wait(400)
  await joinCode(guest, room)
  const back = await until('Binh is back at the same seat with the code', guest, (p) => p.table && p.me === 'Binh' && p.names.length === 8)
  await until('host no longer sees Binh away', host, (p) => !p.away.includes('Binh'), 5000)
  guest.ab('click', '.chat-toggle')
  await until('the chat history comes back after the rejoin', guest, (p) => p.history.length >= 2, 4000)
  guest.shot('rejoined-phone')
  say('Binh purse after rejoin:', back.purse)

  guest.ab('close')
  await until('host sees Binh away after the browser closed', host, (p) => p.away.includes('Binh'), 40_000)
  await enter(other, 'binh')
  await joinCode(other, room)
  await until('a new device with the same name takes the seat back', other, (p) => p.table && p.me === 'Binh')

  await enter(late, 'Stranger')
  await joinCode(late, room)
  await until('a stranger cannot join a running table', late, (p) => !p.table && /Không vào được/.test(p.notice ?? ''), 5000)

  say('host page errors:', host.ab('errors').trim() || 'none')
  host.ab('close')
  other.ab('close')
  await wait(33_000)
  await enter(lateHost, 'An')
  await joinCode(lateHost, room)
  await until('the code is gone once no human is at the table, even for the old name', lateHost, (p) => !p.table && /Không vào được/.test(p.notice ?? ''), 5000)
} catch (e) {
  failures++
  say('ERROR', e.message)
  for (const b of [host, guest, other, late, lateHost]) try { b.shot('fail') } catch {}
} finally {
  for (const b of [host, guest, other, late, lateHost]) try { b.ab('close') } catch {}
  say(failures === 0 ? 'ALL PASS' : `${failures} FAILED`)
}
