import { describe, expect, it, vi } from 'vitest'
import { START_CHIPS, Table, blindsAt, createMatch, getPlayerView, holdemBot, legalHoldemActions, reduce } from '../src/index.ts'
import type { Card, GameState, HoldemState, HoldemView, Rank, Seat, Suit } from '../src/index.ts'

const FACE: Record<string, Rank> = { T: 10, J: 11, Q: 12, K: 13, A: 14 }
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({ id: t, rank: FACE[t[0]!] ?? (Number(t[0]) as Rank), suit: t[1]!.toUpperCase() as Suit }))
const IDS = ['dredge', 'inka', 'pops', 'shank', 'belle', 'hermie', 'vesper', 'knuckles', 'fig', 'inkwell'] as const
const seats = (n: number): Seat[] => IDS.slice(0, n).map((c) => ({ id: c, name: c, character: c, isBot: true }))
const holdem = (n: number, seed = 7) => createMatch('HOLDEM', seats(n), seed) as HoldemState
const actor = (s: GameState) => s.players[s.turnIndex]!.id
const total = (s: GameState) => s.players.reduce((sum, p) => sum + p.chips + (s.phase === 'BETTING' ? p.committed : 0), 0)
const bought = (s: GameState) => s.players.reduce((sum, p) => sum + p.buyIns * START_CHIPS, 0)

describe("Hold'em blinds and turn order", () => {
  it('posts 10/20 left of the dealer, and the seat after the big blind acts first', () => {
    const s = holdem(4)
    const at = (k: number) => (s.dealerIndex + k) % 4
    expect(s.players.map((p) => p.committed)).toEqual([0, 0, 0, 0].map((_, i) => (i === at(1) ? 10 : i === at(2) ? 20 : 0)))
    expect(s.turnIndex).toBe(at(3))
    expect(total(s)).toBe(4 * START_CHIPS)
  })
  it('heads up, the dealer posts the small blind and acts first before the flop', () => {
    const s = holdem(2)
    expect(s.players[s.dealerIndex]!.committed).toBe(10)
    expect(s.turnIndex).toBe(s.dealerIndex)
  })
  it('gives the big blind an option after everyone limps', () => {
    let s: GameState = holdem(3)
    s = reduce(s, { type: 'CALL', playerId: actor(s) })
    s = reduce(s, { type: 'CALL', playerId: actor(s) })
    expect([s.phase, (s as HoldemState).street]).toEqual(['BETTING', 'PREFLOP'])
    expect(legalHoldemActions(s as HoldemState, actor(s))).toMatchObject({ check: true, call: 0, minRaise: 40 })
    s = reduce(s, { type: 'CHECK', playerId: actor(s) })
    expect([(s as HoldemState).street, (s as HoldemState).board.length]).toEqual(['FLOP', 3])
  })
  it('raises the blinds every 10 hands', () => {
    expect([blindsAt(1), blindsAt(10), blindsAt(11), blindsAt(21), blindsAt(131)]).toEqual([[10, 20], [10, 20], [15, 30], [25, 50], [2000, 4000]])
  })
})

describe("Hold'em raises", () => {
  it('refuses a raise below one big blind over the bet, and sets the next minimum to the last raise size', () => {
    let s: GameState = holdem(3)
    expect(() => reduce(s, { type: 'RAISE_TO', playerId: actor(s), total: 30 })).toThrow('illegal raise')
    s = reduce(s, { type: 'RAISE_TO', playerId: actor(s), total: 70 })
    expect(legalHoldemActions(s as HoldemState, actor(s))).toMatchObject({ call: 60, minRaise: 120, maxRaise: START_CHIPS })
  })
  it('a short all-in does not let players who already acted raise again', () => {
    const s = holdem(3)
    const [a, b, c] = [0, 1, 2].map((k) => s.players[(s.dealerIndex + 3 + k) % 3]!)
    c!.chips = 70 - c!.committed
    let g: GameState = reduce(s, { type: 'RAISE_TO', playerId: a!.id, total: 60 })
    g = reduce(g, { type: 'CALL', playerId: b!.id })
    g = reduce(g, { type: 'ALL_IN', playerId: c!.id })
    expect((g as HoldemState).currentBet).toBe(70)
    expect(legalHoldemActions(g as HoldemState, a!.id)).toMatchObject({ call: 10, maxRaise: 0, allIn: false })
  })
})

describe("Hold'em payouts", () => {
  function river(): HoldemState {
    const s = holdem(3)
    const [a, b, c] = s.players
    Object.assign(s, { street: 'RIVER', board: cards('2c 7d 9h Js 3s'), currentBet: 500, acted: [a!.id, b!.id], turnIndex: 2 })
    Object.assign(a!, { hand: cards('Ah Ad'), committed: 100, chips: 0 })
    Object.assign(b!, { hand: cards('Kh Kd'), committed: 500, chips: 1000 })
    Object.assign(c!, { hand: cards('Qh Qd'), committed: 300, chips: 200 })
    return s
  }
  it('pays the short all-in only the main pot, and the side pot to the best of the rest', () => {
    const s = reduce(river(), { type: 'CALL', playerId: 'pops' }) as HoldemState
    expect(s.phase).toBe('SHOWDOWN')
    expect(s.verdict).toMatchObject({ kind: 'SHOWDOWN', won: { dredge: 300, inka: 800 } })
    expect(s.players.map((p) => p.chips)).toEqual([300, 1800, 0])
  })
  it('a player with no chips left is out, and the last one standing wins', () => {
    let s: GameState = reduce(river(), { type: 'CALL', playerId: 'pops' })
    expect(s.players.map((p) => p.alive)).toEqual([true, true, false])
    expect(s.log.some((e) => e.type === 'BUST' && e.by === 'pops')).toBe(true)
    s.players[0]!.alive = false
    s = reduce(reduce(s, { type: 'TIMEOUT' }), { type: 'TIMEOUT' })
    expect([s.phase, s.winnerId]).toEqual(['MATCH_END', 'inka'])
  })
  it('splits a tied pot and gives the odd chip to the first seat after the dealer', () => {
    const s = river()
    s.dealerIndex = 2
    s.players[0]!.hand = cards('Kc Ks')
    s.players[0]!.committed = 101
    const g = reduce(s, { type: 'CALL', playerId: 'pops' }) as HoldemState
    expect(g.verdict).toMatchObject({ won: { dredge: 152, inka: 151 + 798 } })
  })
  it('a fold win pays the contested pot, and the unmatched part of the big blind comes back', () => {
    const start = holdem(3)
    const bigBlind = start.players[(start.dealerIndex + 2) % 3]!
    let s: GameState = reduce(start, { type: 'FOLD', playerId: actor(start) })
    s = reduce(s, { type: 'FOLD', playerId: actor(s) })
    expect(s.verdict).toEqual({ kind: 'FOLDED_OUT', winners: [bigBlind.id], won: { [bigBlind.id]: 20 } })
    expect(s.players.find((p) => p.id === bigBlind.id)!.chips).toBe(START_CHIPS + 10)
  })
})

describe("Hold'em short stacks", () => {
  it('a big blind all-in for less than the small blind ends the hand with no lost chips', () => {
    const s = holdem(2)
    Object.assign(s, { phase: 'ROUND_END', dealerIndex: 0 })
    Object.assign(s.players[0]!, { chips: 6, committed: 0 })
    Object.assign(s.players[1]!, { chips: 2994, committed: 0 })
    const g = reduce(s, { type: 'TIMEOUT' }) as HoldemState
    expect([g.phase, g.board.length]).toEqual(['SHOWDOWN', 5])
    expect(g.players.reduce((sum, p) => sum + p.chips, 0)).toBe(3000)
  })
  it('an uncalled bet returned to the loser is not a win', () => {
    const s = holdem(2)
    const [a, b] = s.players
    Object.assign(s, { street: 'RIVER', board: cards('2c 7d 9h Js 3s'), currentBet: 1400, acted: [a!.id], turnIndex: 1 })
    Object.assign(a!, { hand: cards('Kh Kd'), committed: 1400, chips: 100 })
    Object.assign(b!, { hand: cards('Ah Ad'), committed: 0, chips: 100 })
    const g = reduce(s, { type: 'CALL', playerId: b!.id }) as HoldemState
    expect(g.verdict).toMatchObject({ winners: [b!.id], won: { [b!.id]: 200 } })
    expect(g.players.map((p) => p.chips)).toEqual([1400, 200])
    expect(g.players[0]!.stats.bestPot).toBe(0)
  })
})

describe("Hold'em match", () => {
  it('seats up to 9 players and refuses a 10th', () => {
    expect(holdem(9).players).toHaveLength(9)
    expect(() => holdem(10)).toThrow('2 to 9')
  })
  it.each([2, 6, 9])('a %i-seat bot match keeps every chip and ends with one winner', (n) => {
    let s: GameState = holdem(n, 11 + n)
    let steps = 0
    while (s.phase !== 'MATCH_END' && steps++ < 40_000) {
      expect(total(s)).toBe(n * START_CHIPS)
      const a = s.phase === 'BETTING' ? holdemBot(getPlayerView(s, actor(s)) as HoldemView, 'barracuda', Math.random) : { type: 'TIMEOUT' as const }
      s = reduce(s, a)
    }
    expect(s.phase).toBe('MATCH_END')
    expect(s.players.filter((p) => p.alive).map((p) => [p.id, p.chips])).toEqual([[s.winnerId, n * START_CHIPS]])
  })
  it('hides rival hole cards until the showdown', () => {
    const s = holdem(3)
    const v = getPlayerView(s, 'dredge')
    expect(v.players.map((p) => p.hand?.length ?? 0)).toEqual([2, 0, 0])
  })
})

describe("Hold'em rebuy", () => {
  function busted(): HoldemState {
    const s = reduce(holdem(3), { type: 'TIMEOUT' }) as HoldemState
    Object.assign(s.players[2]!, { alive: false, chips: 0, isBot: false })
    return s
  }
  it('gives a busted player 1500 chips, counts the buy-in, and keeps the player out of the current hand', () => {
    const s = reduce(busted(), { type: 'REBUY', playerId: 'pops' }) as HoldemState
    expect(s.players[2]).toMatchObject({ alive: true, folded: true, chips: START_CHIPS, buyIns: 2, hand: [] })
    expect(s.log.at(-1)).toMatchObject({ type: 'REBUY', by: 'pops', buyIns: 2 })
    expect(legalHoldemActions(s, 'pops').fold).toBe(false)
  })
  it('refuses a rebuy from a player who still has chips, and after the match ends', () => {
    const s = busted()
    expect(() => reduce(s, { type: 'REBUY', playerId: 'dredge' })).toThrow('cannot rebuy')
    const over = { ...s, phase: 'MATCH_END' } as HoldemState
    expect(() => reduce(over, { type: 'REBUY', playerId: 'pops' })).toThrow('cannot rebuy')
  })
  function lastOneLeft(): HoldemState {
    const s = busted()
    Object.assign(s, { phase: 'ROUND_END' })
    Object.assign(s.players[1]!, { alive: false, chips: 0 })
    return s
  }
  it('waits for a busted human to rebuy before it ends the match', () => {
    let s: GameState = reduce(lastOneLeft(), { type: 'TIMEOUT' })
    expect([s.phase, (s as HoldemState).waiting, s.log.at(-1)!.type]).toEqual(['ROUND_END', true, 'REBUY_WAIT'])
    s = reduce(s, { type: 'TIMEOUT' })
    expect([s.phase, s.winnerId]).toEqual(['MATCH_END', 'dredge'])
  })
  it('deals the next hand at once when someone rebuys during the wait', () => {
    let s: GameState = reduce(lastOneLeft(), { type: 'TIMEOUT' })
    s = reduce(s, { type: 'REBUY', playerId: 'pops' })
    expect([s.phase, (s as HoldemState).waiting, s.players[2]!.hand.length, s.players[2]!.folded]).toEqual(['BETTING', false, 2, false])
  })
  it('ends the match without a wait when only bots are out', () => {
    const s = lastOneLeft()
    s.players[2]!.isBot = true
    expect(reduce(s, { type: 'TIMEOUT' }).phase).toBe('MATCH_END')
  })
  it('a busted player cannot see the hole cards of players still in the hand', () => {
    const v = getPlayerView(busted(), 'pops')
    expect(v.players.filter((p) => p.id !== 'pops').map((p) => p.hand?.length ?? 0)).toEqual([0, 0])
  })
  it('a bot match with rebuys keeps every chip that was bought in', () => {
    let s: GameState = holdem(4, 5)
    let steps = 0
    while (s.phase !== 'MATCH_END' && steps++ < 40_000) {
      expect(total(s)).toBe(bought(s))
      const out = s.players.find((p) => !p.alive && p.buyIns < 3)
      if (out) s = reduce(s, { type: 'REBUY', playerId: out.id })
      else s = reduce(s, s.phase === 'BETTING' ? holdemBot(getPlayerView(s, actor(s)) as HoldemView, 'barracuda', Math.random) : { type: 'TIMEOUT' })
    }
    expect(s.phase).toBe('MATCH_END')
    expect(s.players.reduce((n, p) => n + p.buyIns, 0)).toBeGreaterThan(4)
  })
})

describe("Hold'em away seat", () => {
  it('folds for an away player who faces a bet after a short wait, and leaves the seat alone once the player is back', () => {
    vi.useFakeTimers()
    const state = holdem(3)
    for (const p of state.players) p.isBot = false
    const table = new Table({ state, difficulty: 'barracuda', rng: Math.random, onChange: () => {} })
    const first = actor(table.state)
    table.setAway(first, true)
    vi.advanceTimersByTime(1300)
    expect(table.state.log.at(-1)).toMatchObject({ type: 'BET', by: first, move: 'FOLD' })
    const second = actor(table.state)
    table.setAway(second, true)
    table.setAway(second, false)
    vi.advanceTimersByTime(1300)
    expect(actor(table.state)).toBe(second)
    table.stop()
    vi.useRealTimers()
  })
})
