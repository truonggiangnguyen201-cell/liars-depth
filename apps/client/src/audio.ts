export type Sfx = 'tap' | 'deal' | 'place' | 'flip' | 'bet' | 'liar' | 'valve_turn' | 'valve_safe' | 'valve_flood' | 'god_save' | 'win' | 'turn' | 'tick'

let ctx: AudioContext | null = null
let sfxBus: GainNode
let musicBus: GainNode
let noise: AudioBuffer
let levels = { sfx: true, music: true }
let tempo = 1
let muffled = false

function boot(): AudioContext | null {
  if (ctx) return ctx
  ctx = new AudioContext()
  const limiter = ctx.createDynamicsCompressor()
  limiter.connect(ctx.destination)
  sfxBus = ctx.createGain()
  musicBus = ctx.createGain()
  sfxBus.connect(limiter)
  musicBus.connect(limiter)
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  applyLevels()
  startMusic(ctx)
  return ctx
}

export function unlockAudio(): void {
  void boot()?.resume()
}

function applyLevels(): void {
  if (!ctx) return
  sfxBus.gain.setTargetAtTime(levels.sfx ? 0.8 : 0, ctx.currentTime, 0.02)
  musicBus.gain.setTargetAtTime(levels.music && !muffled ? 0.32 : 0, ctx.currentTime, muffled ? 0.05 : 0.6)
}

export function setAudio(next: { sfx: boolean; music: boolean }): void {
  levels = next
  applyLevels()
}
export function silenceMusic(on: boolean): void {
  muffled = on
  applyLevels()
}
export function setTension(high: boolean): void {
  tempo = high ? 1.35 : 1
}

type Tone = { type?: OscillatorType; from: number; to?: number; at?: number; len: number; gain?: number; bus?: GainNode; filter?: number }
function tone({ type = 'sine', from, to = from, at = 0, len, gain = 0.3, bus = sfxBus, filter }: Tone): void {
  const c = ctx!
  const t = c.currentTime + at
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + len)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.012, len / 4))
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  if (filter) {
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = filter
    o.connect(f).connect(g).connect(bus)
  } else o.connect(g).connect(bus)
  o.start(t)
  o.stop(t + len + 0.05)
}

type Hiss = { type?: BiquadFilterType; from: number; to?: number; at?: number; len: number; gain?: number; q?: number; bus?: GainNode }
function hiss({ type = 'bandpass', from, to = from, at = 0, len, gain = 0.3, q = 1, bus = sfxBus }: Hiss): void {
  const c = ctx!
  const t = c.currentTime + at
  const s = c.createBufferSource()
  const f = c.createBiquadFilter()
  const g = c.createGain()
  s.buffer = noise
  s.loop = true
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, len / 3))
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  s.connect(f).connect(g).connect(bus)
  s.start(t, Math.random())
  s.stop(t + len + 0.05)
}

const bubble = (at: number, pitch = 400): void => tone({ from: pitch, to: pitch * 2.4, at, len: 0.09, gain: 0.12 })

const SOUNDS: Record<Sfx, () => void> = {
  tap: () => tone({ type: 'triangle', from: 520, to: 360, len: 0.05, gain: 0.12 }),
  deal: () => {
    for (let i = 0; i < 5; i++) hiss({ from: 2600, to: 900, at: i * 0.09, len: 0.09, gain: 0.22 })
  },
  place: () => {
    hiss({ from: 1800, to: 500, len: 0.1, gain: 0.3 })
    tone({ from: 150, to: 70, len: 0.12, gain: 0.35 })
    bubble(0.08, 500)
  },
  flip: () => hiss({ from: 900, to: 3800, len: 0.1, gain: 0.28 }),
  bet: () => {
    tone({ type: 'triangle', from: 900, to: 620, len: 0.09, gain: 0.2 })
    bubble(0.06, 380)
    bubble(0.14, 520)
  },
  liar: () => {
    tone({ from: 180, to: 45, len: 0.35, gain: 0.9 })
    hiss({ type: 'lowpass', from: 1800, to: 200, len: 0.3, gain: 0.6 })
    tone({ type: 'sawtooth', from: 220, to: 208, at: 0.06, len: 0.9, gain: 0.16, filter: 1400 })
    tone({ type: 'sawtooth', from: 311, to: 294, at: 0.06, len: 0.9, gain: 0.14, filter: 1400 })
  },
  valve_turn: () => {
    for (let i = 0; i < 4; i++) tone({ type: 'sawtooth', from: 620 + i * 60, to: 480 + i * 70, at: i * 0.32, len: 0.26, gain: 0.2, filter: 1900 })
  },
  valve_safe: () => {
    hiss({ type: 'highpass', from: 3200, to: 1400, len: 1.1, gain: 0.28 })
    ;[523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, at: 0.25 + i * 0.1, len: 0.4, gain: 0.14 }))
  },
  valve_flood: () => {
    hiss({ type: 'lowpass', from: 300, to: 2400, len: 1.9, gain: 0.8 })
    tone({ from: 90, to: 36, len: 1.6, gain: 0.7 })
    for (let i = 0; i < 4; i++) tone({ type: 'square', from: 3000 + i * 700, to: 1500, at: 0.1 + i * 0.07, len: 0.05, gain: 0.08 })
    for (let i = 0; i < 12; i++) bubble(0.5 + i * 0.1, 250 + Math.random() * 400)
  },
  god_save: () => {
    tone({ from: 120, to: 40, len: 0.9, gain: 0.7 })
    hiss({ type: 'highpass', from: 1200, to: 5200, len: 1.4, gain: 0.2 })
    ;[262, 330, 392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, at: 0.1 + i * 0.09, len: 2.2, gain: 0.13 }))
  },
  win: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', from: f, at: i * 0.13, len: 0.7, gain: 0.2 })),
  turn: () => {
    tone({ type: 'triangle', from: 660, len: 0.16, gain: 0.14 })
    tone({ type: 'triangle', from: 880, at: 0.1, len: 0.22, gain: 0.14 })
  },
  tick: () => tone({ type: 'square', from: 1200, to: 900, len: 0.03, gain: 0.07 }),
}

export function play(name: Sfx): void {
  if (ctx?.state === 'running' && levels.sfx) SOUNDS[name]()
}

export function babble(pitch: number, syllables = 3): void {
  if (ctx?.state !== 'running' || !levels.sfx) return
  for (let i = 0; i < syllables; i++) {
    const f = pitch * (0.85 + Math.random() * 0.4)
    tone({ type: 'sawtooth', from: f, to: f * (0.8 + Math.random() * 0.4), at: i * 0.12, len: 0.11, gain: 0.16, filter: 700 + Math.random() * 1100 })
  }
}

const BASS = [55, 65.4, 73.4, 77.8, 82.4, 77.8, 73.4, 65.4, 73.4, 87.3, 98, 103.8, 82.4, 92.5, 103.8, 98]
const HORN = [[220, 261.6, 329.6], [293.7, 349.2, 440], [246.9, 329.6, 415.3]]

function startMusic(c: AudioContext): void {
  let next = c.currentTime + 0.2
  let beat = 0
  const sea = c.createBufferSource()
  const low = c.createBiquadFilter()
  const g = c.createGain()
  sea.buffer = noise
  sea.loop = true
  low.type = 'lowpass'
  low.frequency.value = 170
  g.gain.value = 0.55
  sea.connect(low).connect(g).connect(musicBus)
  sea.start()
  setInterval(() => {
    if (c.state !== 'running') return
    if (next < c.currentTime) next = c.currentTime + 0.05
    while (next < c.currentTime + 0.4) {
      const at = next - c.currentTime
      const len = 60 / (74 * tempo)
      tone({ type: 'triangle', from: BASS[beat % 16]!, at, len: len * 0.95, gain: 0.7, bus: musicBus, filter: 420 })
      hiss({ type: 'highpass', from: 5200, at: at + (beat % 2 ? 0 : len * 0.66), len: 0.09, gain: beat % 2 ? 0.13 : 0.06, bus: musicBus })
      if (beat % 8 === 4) for (const f of HORN[Math.floor(beat / 8) % 3]!) tone({ type: 'sawtooth', from: f, to: f * 0.985, at, len: len * 2.6, gain: 0.07, bus: musicBus, filter: 850 })
      if (beat % 32 === 14) tone({ from: 1180, at, len: 1.8, gain: 0.07, bus: musicBus })
      next += len
      beat++
    }
  }, 120)
}
