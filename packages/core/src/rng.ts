export type Rng = () => number

export function mulberry32(seed: number): { next: Rng; state: () => number } {
  let a = seed >>> 0
  return {
    next: () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    state: () => a,
  }
}

// One 32-bit stream can be brute-forced from a single hand, so the server passes several seeds and the streams are summed.
export function rollInt(holder: { rng: readonly number[] }, sides: number): number {
  const streams = holder.rng.map(mulberry32)
  const sum = streams.reduce((total, r) => total + r.next(), 0)
  holder.rng = streams.map((r) => r.state())
  return Math.floor((sum % 1) * sides)
}

export function shuffle<T>(items: readonly T[], int: (sides: number) => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1)
    const t = a[i]!
    a[i] = a[j]!
    a[j] = t
  }
  return a
}
