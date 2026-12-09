import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Table, createMatch, mulberry32, reduce } from '../src/index.ts'
import type { Mode, PokerState, Seat } from '../src/index.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const seats: Seat[] = (['dredge', 'inka', 'pops'] as const).map((c, i) => ({ id: c, name: c, character: c, isBot: i > 0 }))
const open = (mode: Mode, untimed = false) =>
  new Table({ state: createMatch(mode, seats, 11), difficulty: 'minnow', rng: mulberry32(3).next, onChange: () => {}, untimed })

it.each(['POKER', 'JQKA'] as const)('%s reaches the end with one idle human', (mode) => {
  const t = open(mode)
  vi.advanceTimersByTime(3_600_000)
  expect(t.state.phase).toBe('MATCH_END')
})

it('keeps one 15 s swap window while players swap one by one', () => {
  const state = createMatch('POKER', seats, 11) as PokerState
  state.phase = 'SWAP'
  const t = new Table({ state, difficulty: 'minnow', rng: () => 0, onChange: () => {} })
  vi.advanceTimersByTime(4_000)
  expect(t.state.players.map((p) => p.swap !== 'none')).toEqual([false, true, true])
  expect(t.snapshot('dredge').remainingMs).toBe(11_000)
})

it('an untimed table waits for the human', () => {
  const t = open('JQKA', true)
  vi.advanceTimersByTime(600_000)
  expect(t.state.players[t.state.turnIndex]!.id).toBe('dredge')
})

it('a bot takes over a seat in the middle of a turn', () => {
  const t = open('JQKA', true)
  vi.advanceTimersByTime(600_000)
  const before = t.state.eventCount
  t.takeOver('dredge', 'barracuda')
  vi.advanceTimersByTime(6_000)
  expect(t.state.eventCount).toBeGreaterThan(before)
})

it('a takeover does not give another player more time', () => {
  const t = open('JQKA')
  vi.advanceTimersByTime(1_000)
  const before = t.snapshot('dredge').remainingMs
  t.takeOver('inka', 'barracuda')
  expect(t.snapshot('dredge').remainingMs).toBe(before)
})

it('every seed of a match changes the deal', () => {
  const deal = (...seeds: [number, ...number[]]): string => JSON.stringify(createMatch('JQKA', seats, ...seeds).players.map((p) => p.hand.map((c) => c.id)))
  expect(deal(1, 2, 3, 4)).toBe(deal(1, 2, 3, 4))
  expect(new Set([deal(1, 2, 3, 4), deal(9, 2, 3, 4), deal(1, 2, 3, 9), deal(1)]).size).toBe(4)
})

it('a showdown that everyone ties skips the penalty', () => {
  const s = createMatch('POKER', seats, 11) as PokerState
  expect(reduce({ ...s, phase: 'SHOWDOWN', penalties: [] }, { type: 'TIMEOUT' }).phase).toBe('ROUND_END')
})
