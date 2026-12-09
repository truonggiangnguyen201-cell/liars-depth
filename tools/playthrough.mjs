// Plays one match with real clicks through agent-browser.
// Usage: node tools/playthrough.mjs <JQKA|POKER|HOLDEM> <width> <height> <shots folder> [tutorial]
// Env: BOTS picks the rival count, MAX_MIN caps the run in minutes (default 14), URL picks the page, ALLIN=1 makes Hold'em go all-in every turn and take one rebuy.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const [mode = 'JQKA', width = '1440', height = '900', shots = 'shots', tutorial] = process.argv.slice(2)
mkdirSync(shots, { recursive: true })
const cli = join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm/node_modules/agent-browser/bin/agent-browser.js')
const ab = (...args) => execFileSync(process.execPath, [cli, '--session', `play-${mode}-${width}`, '--args', '--mute-audio', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const js = (code) => {
  const out = JSON.parse(ab('eval', code, '--json'))
  return out.data?.result ?? out.result
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const taken = new Set()
const shot = (name) => {
  if (taken.has(name)) return
  taken.add(name)
  ab('screenshot', join(shots, `${mode}-${width}${tutorial ? '-tut' : ''}-${name}.png`))
}

const PROBE = `(() => {
  const has = (s) => !!document.querySelector(s)
  const seen = (e) => e.offsetWidth > 0 && !e.disabled
  const off = [...document.querySelectorAll('button, .plate, .center figcaption, h2')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.matches('.card') && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) }).map((e) => (e.textContent || e.ariaLabel || e.className).slice(0, 30))
  return { end: has('.match-end'), lesson: [...document.querySelectorAll('.sheet h2')].some((e) => e.textContent.includes('nắm luật')), hold: has('.wheel.hold'), reveal: has('.reveal .verdict h2'), flood: has('.valve.flood'), safe: has('.valve .verdict h2.true'), swap: has('.veil.swap'),
    veil: has('.veil'), liar: has('.liar:enabled'), cards: document.querySelectorAll('.hand button.card:enabled').length, mine: has('.status.me'), showdown: has('.bet-line') && has('.card.best'), board: document.querySelectorAll('.board .flip').length,
    call: has('.main-row .teal:enabled'), raise: has('.raises .brass:enabled'), coach: document.querySelector('.coach p')?.textContent ?? '', round: document.querySelector('.hud b')?.textContent, fast: [...document.querySelectorAll('.hud .btn')].some(seen), rebuy: has('.actions.rebuy .btn'), me: document.querySelector('.my-plate b')?.textContent, off }
})()`

ab('set', 'viewport', width, height)
ab('open', process.env.URL ?? 'http://localhost:8820/')
ab('wait', '.title .btn.xl')
ab('click', '.title .btn.xl')
await wait(500)
ab('click', `.mode:nth-child(${['JQKA', 'POKER', 'HOLDEM'].indexOf(mode) + 1}) ${tutorial ? '.pair .btn:first-child' : '.wide'}`)
await wait(500)
if (process.env.BOTS) ab('click', `.setup .choice:first-of-type button:nth-child(${process.env.BOTS})`)
if (!tutorial) ab('click', '.setup .btn.xl')

const overflow = new Set()
const coach = new Set()
const started = Date.now()
let result = 'timeout'
let clicks = 0
let last = ''
let rebuys = 0
while (Date.now() - started < Number(process.env.MAX_MIN ?? 14) * 60_000) {
  const p = js(PROBE)
  p.off.forEach((x) => overflow.add(x))
  if (p.coach && !coach.has(p.coach)) {
    coach.add(p.coach)
    shot(`coach${coach.size}`)
  }
  if (p.reveal) shot('reveal')
  if (p.safe) shot('safe')
  if (p.flood) shot('flood')
  if (p.showdown) shot('showdown')
  if (p.board === 4 && !p.veil) shot('turn')
  if (p.round !== last) console.log((last = p.round), `${Math.round((Date.now() - started) / 1000)} s`)
  if (p.end || p.lesson) {
    await wait(1500)
    shot('end')
    result = p.end ? 'match end reached' : 'lesson end reached'
    break
  }
  try {
    if (p.hold) {
      shot('hold')
      const { x, y } = js(`(() => { const r = document.querySelector('.wheel.hold').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
      ab('mouse', 'move', String(x), String(y))
      ab('mouse', 'down')
      await wait(1100)
      ab('mouse', 'up')
      clicks++
    } else if (p.swap) {
      await wait(500)
      shot('swap')
      if (tutorial) {
        ab('click', '.offer .card')
        await wait(350)
        ab('click', '[data-mine="D13"]')
      } else {
        ab('drag', '.offer .card', '[data-mine]')
        await wait(400)
        console.log('drag swap worked:', !js('!!document.querySelector(".veil.swap")'))
      }
      clicks += 2
    } else if (p.rebuy && process.env.ALLIN && rebuys === 0) {
      shot('busted')
      ab('click', '.actions.rebuy .btn')
      rebuys++
      await wait(800)
      const after = js(PROBE)
      console.log('rebuy:', p.me, '->', after.me, after.me?.endsWith('(lần 2)') ? 'PASS' : 'FAIL')
      shot('rebought')
    } else if (p.fast) ab('click', '.hud .btn')
    else if (p.mine && !p.veil) {
      shot('turn-mine')
      if (p.liar && (tutorial || Math.random() < 0.4 || p.cards === 0)) ab('click', '.liar')
      else if (mode === 'JQKA') {
        ab('click', tutorial ? '.hand button[aria-label="Q"]' : '.hand button.card:enabled')
        await wait(300)
        shot('picked')
        ab('click', '.play-btn')
      } else if (process.env.ALLIN && mode === 'HOLDEM' && rebuys === 0) {
        ab('click', '.raises .btn.coral')
        await wait(300)
        ab('click', '.raises .btn.coral')
      } else if (p.raise && Math.random() < 0.3) ab('click', '.raises .brass:enabled')
      else ab('click', '.main-row .teal')
      clicks++
    }
  } catch (e) {
    console.log('click missed:', String(e.message).split('agent-browser.js').at(-1).slice(0, 120), String(e.stdout ?? '').slice(0, 160))
  }
  await wait(350)
}
console.log(result, `after ${Math.round((Date.now() - started) / 1000)} s, ${clicks} actions`)
if (tutorial) {
  ab('click', '.sheet .btn.xl')
  await wait(2500)
  console.log('real match after the lesson:', js('[...document.querySelectorAll(".rivals .plate b")].map((e) => e.textContent).join("/") + ", lesson closed: " + !document.querySelector(".sheet")'))
}
console.log('off screen:', [...overflow])
console.log('page errors:', ab('errors').trim() || 'none')
if (tutorial) console.log([...coach])
ab('close')
