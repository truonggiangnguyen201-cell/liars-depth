// Plays one online room with two agent-browser sessions: drop, reconnect, bot takeover, rematch.
// Usage: node tools/online.mjs <JQKA|POKER|HOLDEM> <shots folder> [url]. HOLDEM fills 6 seats and skips the match end, which takes about 36 minutes. Needs `npm run dev` and `npm run server`.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const [mode = 'JQKA', shots = 'shots', url = 'http://localhost:8820/'] = process.argv.slice(2)
mkdirSync(shots, { recursive: true })
const cli = join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm/node_modules/agent-browser/bin/agent-browser.js')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const started = Date.now()
const say = (...x) => console.log(`${Math.round((Date.now() - started) / 1000)} s`, ...x)

function browser(name) {
  const ab = (...args) => execFileSync(process.execPath, [cli, '--session', `online-${name}`, '--args', '--mute-audio', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const js = (code) => {
    const out = JSON.parse(ab('eval', code, '--json'))
    return out.data?.result ?? out.result
  }
  return { name, ab, js, shot: (s) => ab('screenshot', join(shots, `online-${mode}-${name}-${s}.png`)) }
}
const look = `({ table: !!document.querySelector('.table'), room: document.querySelector('.room-code')?.textContent, round: document.querySelector('.hud b')?.textContent, rank: document.querySelector('.table-rank b')?.textContent, status: document.querySelector('.status')?.textContent, notice: document.querySelector('.notice')?.textContent,
  mine: !!document.querySelector('.status.me'), veil: !!document.querySelector('.veil'), hold: !!document.querySelector('.wheel.hold'), swap: !!document.querySelector('.veil.swap'), end: !!document.querySelector('.match-end'), liar: !!document.querySelector('.liar:enabled'), hand: document.querySelectorAll('.hand .card').length, names: [...document.querySelectorAll('.plate b')].map((e) => e.textContent) })`

function act(b, p) {
  try {
    if (p.hold) {
      const { x, y } = b.js(`(() => { const r = document.querySelector('.wheel.hold').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
      b.ab('mouse', 'move', String(x), String(y))
      b.ab('mouse', 'down')
      return wait(1100).then(() => b.ab('mouse', 'up'))
    }
    if (p.swap) b.ab('click', '.veil.swap .btn')
    else if (p.mine && !p.veil) {
      if (mode !== 'JQKA') b.ab('click', '.main-row .teal')
      else if (p.liar && (p.hand === 0 || Math.random() < 0.4)) b.ab('click', '.liar')
      else {
        b.ab('click', '.hand button.card:enabled')
        b.ab('click', '.play-btn')
      }
    }
  } catch (e) {
    say('click missed by', b.name, String(e.message).split('agent-browser.js').at(-1).slice(0, 70))
  }
}

const host = browser('host')
const guest = browser('guest')
const both = [host, guest]
const until = async (what, b, test, ms = 60_000, play = [b]) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(250)) {
    for (const x of play) await act(x, x.js(look))
    const p = b.js(look)
    if (test(p)) return say('OK', what), p
  }
  throw new Error(`FAIL ${what}: ${JSON.stringify(b.js(look))}`)
}

try {
  for (const b of both) {
    b.ab('set', 'viewport', '1440', '900')
    b.ab('open', url)
    await wait(1000)
    b.ab('click', '.title .btn.xl')
    await wait(400)
    b.ab('find', 'text', 'Chơi online', 'click')
    await wait(400)
    b.ab('fill', '.setup .field input:not(.code)', b.name === 'host' ? 'An' : 'Binh')
  }
  host.ab('click', '.setup .btn.xl')
  const { room } = await until('room created', host, (p) => p.room)
  guest.ab('fill', 'input.code', room)
  guest.ab('click', '.setup .btn.teal')
  await until('guest joined', guest, (p) => p.room === room)
  if (mode === 'POKER') host.ab('find', 'text', 'Poker', 'click')
  if (mode === 'HOLDEM') host.ab('find', 'text', "Hold'em", 'click')
  await wait(300)
  host.ab('click', `.setup .choice:nth-of-type(2) button:nth-of-type(${mode === 'HOLDEM' ? 5 : 2})`)
  await wait(500)
  host.shot('room')
  host.ab('click', '.setup .btn.xl')
  const a = await until('host at the table', host, (p) => p.table, 10_000, [])
  const g = await until('guest at the table', guest, (p) => p.table && p.hand > 0, 10_000, [])
  say('same table:', a.round === g.round && a.rank === g.rank, a.names.join('/'), '|', g.names.join('/'))
  for (let i = 0; i < 12; i++) for (const b of both) await act(b, b.js(look))
  host.shot('table')

  guest.ab('reload')
  await until('guest is back after a page reload', guest, (p) => p.table, 15_000, [])
  guest.js(`(window.__drops = 0, true)`)
  guest.ab('set', 'offline', 'on')
  await wait(6000)
  say('guest offline for 6 s, status:', guest.js(look).status)
  guest.ab('set', 'offline', 'off')
  await until('guest is online again', guest, (p) => p.table && !p.status?.includes('Mất kết nối'), 24_000, [host])

  guest.ab('close')
  say('guest browser closed')
  const closed = Date.now()
  const turns = []
  let since = 0
  for (let p = host.js(look); !p.end && Date.now() - closed < 240_000 && turns.filter((x) => x.after > 33).length < 3; p = host.js(look)) {
    const thinking = p.status === 'Binh đang nghĩ'
    if (thinking && !since) since = Date.now()
    if (!thinking && since) {
      turns.push({ after: Math.round((since - closed) / 1000), took: Math.round((Date.now() - since) / 100) / 10 })
      since = 0
    }
    await act(host, p)
  }
  say('turns of the empty seat (a bot needs under 7 s, a timeout needs 20 s):', JSON.stringify(turns))
  if (mode === 'HOLDEM') say('seats at the table:', host.js(look).names.length, '(match end skipped)')
  else {
    const end = await until('match ends with a bot in the empty seat', host, (p) => p.end, 900_000)
    say(end.round)
    host.shot('end')
    await wait(1500)
    host.ab('click', '.match-end .xl')
    await until('rematch returns the host to the room', host, (p) => p.room === room, 10_000, [])
  }
  say('host page errors:', host.ab('errors').trim() || 'none')
} catch (e) {
  say(e.message)
  for (const b of both) try { b.shot('fail') } catch {}
} finally {
  for (const b of both) try { b.ab('close') } catch {}
}
