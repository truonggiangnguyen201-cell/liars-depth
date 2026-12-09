import { describe, expect, it } from 'vitest'
import { TABLE_RANKS, bettingRoundDone, blackPenalty, createMatch, evaluateBest, getPlayerView, isHonestPlay, isLegalPlay, jqkaDeck, legalPokerActions, nextAlivePlayer, pokerPenalties, reduce, resolveSwap } from '../src/index.ts'
import type { Card, GameState, JqkaState, PokerState, Rank, Seat, Suit } from '../src/index.ts'

const FACE: Record<string, Rank> = { T: 10, J: 11, Q: 12, K: 13, A: 14 }
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({ id: t, rank: FACE[t[0]!] ?? (Number(t[0]) as Rank), suit: t[1]!.toUpperCase() as Suit }))
const jq = (...ranks: (Rank | 'JOKER')[]): Card[] => ranks.map((rank, i) => ({ id: `${rank}/${i}`, rank }))
const seats = (n: number): Seat[] =>
  (['dredge', 'inka', 'pops', 'shank'] as const).slice(0, n).map((c) => ({ id: c, name: c, character: c, isBot: true }))
const poker = (n = 3, seed = 7) => createMatch('POKER', seats(n), seed) as PokerState
const jqka = (n = 3, seed = 7) => createMatch('JQKA', seats(n), seed) as JqkaState
const actor = (s: GameState) => s.players[s.turnIndex]!.id

describe('evaluateBest', () => {
  it.each([
    ['Ah Kd 9s 7c 5h 3d 2s', 0], ['Ah Ad 9s 7c 5h 3d 2s', 1], ['Ah Ad 9s 9c 5h 3d 2s', 2],
    ['Ah Ad As 9c 5h 3d 2s', 3], ['9h 8d 7s 6c 5h Ad As', 4], ['Ah 9h 7h 4h 2h Kd Ks', 5],
    ['Ah Ad As 9c 9h 3d 2s', 6], ['Ah Ad As Ac 9h 9d 2s', 7], ['9h 8h 7h 6h 5h Ad As', 8],
  ])('%s is category %i', (text, category) => expect(evaluateBest(cards(text)).category).toBe(category))

  it('ranks A-2-3-4-5 as the lowest straight', () => {
    const wheel = evaluateBest(cards('Ah 2d 3s 4c 5h 9d Ks'))
    expect(wheel.category).toBe(4)
    expect(wheel.score).toBeLessThan(evaluateBest(cards('2h 3d 4s 5c 6h Td Ks')).score)
  })
  it('does not wrap Q-K-A-2-3', () => expect(evaluateBest(cards('Qh Kd As 2c 3h 7d 8s')).category).toBe(0))
  it('breaks ties with the kicker and keeps real ties', () => {
    const board = 'Ah Ad 9s 7c 5h'
    expect(evaluateBest(cards(`${board} Kd 2s`)).score).toBeGreaterThan(evaluateBest(cards(`${board} Qd Js`)).score)
    expect(evaluateBest(cards(`${board} 3d 2s`)).score).toBe(evaluateBest(cards(`${board} 4d 2c`)).score)
  })
  it('compares full houses by the triple', () =>
    expect(evaluateBest(cards('3h 3d 3s 2c 2h')).score).toBeGreaterThan(evaluateBest(cards('2h 2d 2s Ac Ah')).score))
})

describe('poker rounds', () => {
  it('starts with a one-tube ante and the player left of the dealer', () => {
    const s = poker()
    expect(s.players.map((p) => p.committed)).toEqual([1, 1, 1])
    expect(s.turnIndex).toBe((s.dealerIndex + 1) % 3)
  })
  it('reopens the round after a raise', () => {
    let s = poker() as GameState
    s = reduce(s, { type: 'CHECK', playerId: actor(s) })
    s = reduce(s, { type: 'RAISE', playerId: actor(s), amount: 2 })
    expect((s as PokerState).currentBet).toBe(3)
    expect(bettingRoundDone(s as PokerState)).toBe(false)
    s = reduce(s, { type: 'CALL', playerId: actor(s) })
    expect(s.phase).toBe('BETTING')
    s = reduce(s, { type: 'CALL', playerId: actor(s) })
    expect([s.phase, (s as PokerState).board.length]).toEqual(['SWAP', 3])
    s = reduce(s, { type: 'TIMEOUT' })
    expect([s.phase, (s as PokerState).street, (s as PokerState).board.length]).toEqual(['BETTING', 'FLOP', 3])
    expect(s.turnIndex).toBe(nextAlivePlayer(s.players, (s as PokerState).dealerIndex))
  })
  it('forbids a check while facing a raise, and a raise past 8', () => {
    const s = poker()
    s.currentBet = 7
    expect(legalPokerActions(s, actor(s))).toEqual({ check: false, call: 6, raise: [1], allIn: true, fold: true })
    expect(() => reduce(s, { type: 'CHECK', playerId: actor(s) })).toThrow()
    expect(() => reduce(s, { type: 'RAISE', playerId: actor(s), amount: 2 })).toThrow()
  })
  it('swaps one offered card, once', () => {
    const p = poker().players[0]!
    p.hand = cards('2h 3d')
    p.swapOffer = cards('Ah Kd Qs')
    expect(() => resolveSwap(p, '2h', '9c')).toThrow()
    resolveSwap(p, '2h', 'Ah')
    expect(p.hand.map((c) => c.id)).toEqual(['Ah', '3d'])
    expect(() => resolveSwap(p, '3d', 'Kd')).toThrow()
  })
  it('penalises losers and folders by their own tubes, lowest first', () => {
    const s = poker(4)
    ;[5, 2, 5, 1].forEach((n, i) => (s.players[i]!.committed = n))
    expect(pokerPenalties(s, ['dredge'])).toEqual([
      { playerId: 'shank', tubes: 1 }, { playerId: 'inka', tubes: 2 }, { playerId: 'pops', tubes: 5 },
    ])
  })
  it.each([[8, 0.98, 0.996], [7, 0.85, 0.9], [2, 0.21, 0.29]])('a %i-tube loser floods between %f and %f of the time', (tubes, low, high) => {
    let floods = 0
    for (let seed = 0; seed < 2000; seed++) {
      const s = { ...poker(3, seed * 7919), phase: 'PENALTY' as const, penalties: [{ playerId: 'dredge', tubes }] }
      if (!reduce(s, { type: 'TURN_VALVE', playerId: 'dredge' }).players[0]!.alive) floods++
    }
    expect(floods / 2000).toBeGreaterThanOrEqual(low)
    expect(floods / 2000).toBeLessThanOrEqual(high)
  })
  it('God Save spares about 1% of the 8-tube losers and nobody else', () => {
    const saves = (tubes: number): number =>
      Array.from({ length: 4000 }, (_, seed) => reduce({ ...poker(3, seed * 7919), phase: 'PENALTY', penalties: [{ playerId: 'dredge', tubes }] }, { type: 'TURN_VALVE', playerId: 'dredge' }))
        .filter((s) => s.penalties[0]!.result === 'saved' && s.players[0]!.alive && s.log.at(-1)?.type === 'VALVE').length
    expect(saves(8)).toBeGreaterThan(20)
    expect(saves(8)).toBeLessThan(60)
    expect(saves(7)).toBe(0)
  })
  it('ends without a reveal when everyone else folds', () => {
    let s = poker() as GameState
    s = reduce(s, { type: 'FOLD', playerId: actor(s) })
    s = reduce(s, { type: 'FOLD', playerId: actor(s) })
    const winner = s.players.find((p) => !p.folded)!.id
    expect(s.verdict).toEqual({ kind: 'FOLDED_OUT', winners: [winner] })
    const folder = s.players.find((p) => p.folded)!.id
    expect(getPlayerView(s, folder).players.filter((p) => p.hand).map((p) => p.id)).toEqual([folder])
  })
  it('an all-in before the flop runs the board out and nobody swaps', () => {
    let s = poker(2) as GameState
    s = reduce(s, { type: 'ALL_IN', playerId: actor(s) })
    s = reduce(s, { type: 'CALL', playerId: actor(s) })
    expect([s.phase, ...s.players.map((p) => p.swap)]).toEqual(['SHOWDOWN', 'none', 'none'])
    expect((s as PokerState).board).toHaveLength(5)
  })
})

describe('JQKAce rules', () => {
  it('treats Jokers as the table rank', () => {
    expect(isHonestPlay(jq(13, 'JOKER'), 13)).toBe(true)
    expect(isHonestPlay(jq('JOKER', 'JOKER'), 11)).toBe(true)
    expect(isHonestPlay(jq(12, 'JOKER'), 13)).toBe(false)
  })
  it('allows one rank plus Jokers, 1 to 3 cards', () => {
    expect([jq(13, 13), jq(13, 'JOKER'), jq(12, 12, 'JOKER'), jq('JOKER')].map(isLegalPlay)).toEqual([true, true, true, true])
    expect([jq(13, 12), jq(11, 14, 'JOKER'), jq(), jq(13, 13, 13, 13)].map(isLegalPlay)).toEqual([false, false, false, false])
  })

  const called = (play: Card[]): GameState => {
    const s = jqka()
    s.turnIndex = 0
    s.tableRank = 13
    s.players[0]!.hand = [...play, { id: 'spare', rank: 11 }]
    const played = reduce(s, { type: 'PLAY', playerId: 'dredge', cardIds: play.map((c) => c.id) })
    return reduce(played, { type: 'CALL_LIAR', playerId: 'inka' })
  }
  const black = jq(13).map((c) => ({ ...c, black: true }))

  it('deals one black card per round, and it has the table rank', () => {
    const ranks = new Set<unknown>()
    for (const rank of TABLE_RANKS) {
      const deck = jqkaDeck(rank)
      expect(deck.filter((c) => c.black).map((c) => c.rank)).toEqual([rank])
      expect(deck.filter((c) => c.rank === rank)).toHaveLength(6)
      expect(deck).toHaveLength(26)
    }
    for (let seed = 0; seed < 60; seed++) {
      const s = jqka(4, seed)
      const black = s.players.flatMap((p) => p.hand).filter((c) => c.black)
      expect(black.every((c) => c.rank === s.tableRank)).toBe(true)
      black.forEach((c) => ranks.add(c.rank))
    }
    expect(ranks.size).toBe(4)
  })
  it('punishes the liar, or the caller when the play was true', () => {
    expect(called(jq(12)).penalties.map((p) => p.playerId)).toEqual(['dredge'])
    expect(called(jq(13)).penalties.map((p) => p.playerId)).toEqual(['inka'])
  })
  it('a revealed black card spares its owner and makes everyone else turn, starting with the caller', () =>
    expect(called(black).penalties.map((p) => p.playerId)).toEqual(['inka', 'pops']))
  it('skips dead players in a black penalty and stops at one survivor', () => {
    const s = jqka(4)
    s.players[2]!.alive = false
    s.phase = 'PENALTY'
    s.penalties = blackPenalty(s.players, 'dredge', 'inka')
    expect(s.penalties.map((p) => p.playerId)).toEqual(['inka', 'shank'])
    for (const p of s.players) p.floodedValve = 0
    let g = reduce(s, { type: 'TURN_VALVE', playerId: 'inka' })
    g = reduce(g, { type: 'TURN_VALVE', playerId: 'shank' })
    expect([g.phase, g.winnerId]).toEqual(['MATCH_END', 'dredge'])
  })
  it('the caller leads the round after a black card', () => {
    let s = called(black)
    for (const p of s.players) p.floodedValve = 5
    do s = reduce(s, { type: 'TIMEOUT' })
    while (s.phase === 'PENALTY')
    expect(actor(reduce(s, { type: 'TIMEOUT' }))).toBe('inka')
  })
  it('forces the only player with cards to call', () => {
    const s = jqka(2)
    s.turnIndex = 0
    s.players[0]!.hand = jq(13)
    const g = reduce(s, { type: 'PLAY', playerId: 'dredge', cardIds: ['13/0'] })
    expect(() => reduce(g, { type: 'PLAY', playerId: 'inka', cardIds: [g.players[1]!.hand[0]!.id] })).toThrow()
    expect(reduce(g, { type: 'TIMEOUT' }).phase).toBe('REVEAL')
  })
  it('refuses a call before the first play, a foreign card and a repeated card', () => {
    const s = jqka()
    const me = s.players[s.turnIndex]!
    const first = me.hand[0]!.id
    expect(() => reduce(s, { type: 'CALL_LIAR', playerId: me.id })).toThrow()
    expect(() => reduce(s, { type: 'PLAY', playerId: me.id, cardIds: ['nope'] })).toThrow()
    expect(() => reduce(s, { type: 'PLAY', playerId: me.id, cardIds: [first, first] })).toThrow()
  })
  it('floods at the sixth valve at the latest', () => {
    const s = jqka(2)
    s.players[0]!.floodedValve = 5
    s.players[0]!.valvesTurned = 5
    s.phase = 'PENALTY'
    s.penalties = [{ playerId: 'dredge', tubes: 1 }]
    expect(getPlayerView(s, 'inka').players[0]!.risk).toBe(1)
    expect(reduce(s, { type: 'TURN_VALVE', playerId: 'dredge' }).players[0]!.alive).toBe(false)
  })
})

it('nextAlivePlayer skips the dead, the folded and the empty-handed', () => {
  const p = poker(4).players
  p[1]!.alive = false
  p[2]!.folded = true
  expect([nextAlivePlayer(p, 0), nextAlivePlayer(p, 0, { skipFolded: true })]).toEqual([2, 3])
  p[3]!.hand = []
  expect(nextAlivePlayer(p, 0, { skipFolded: true, mustHaveCards: true })).toBe(0)
})

describe('getPlayerView', () => {
  it.each(['POKER', 'JQKA'] as const)('%s hides every secret from a living player', (mode) => {
    const s = createMatch(mode, seats(3), 5)
    const text = JSON.stringify(getPlayerView(s, 'dredge'))
    for (const other of s.players.slice(1)) for (const c of other.hand) expect(text).not.toContain(`"${c.id}"`)
    for (const key of ['floodedValve', '"rng"', '"deck"', '"stats"']) expect(text).not.toContain(key)
  })
  it('hides face-down plays', () => {
    const s = jqka()
    const me = s.players[s.turnIndex]!
    const id = me.hand[0]!.id
    const other = s.players.find((p) => p.id !== me.id)!.id
    expect(JSON.stringify(getPlayerView(reduce(s, { type: 'PLAY', playerId: me.id, cardIds: [id] }), other))).not.toContain(`"${id}"`)
  })
  it('hides swap offers, and lets a ghost see hands', () => {
    const s = poker()
    s.players[1]!.swapOffer = cards('Ah Kd Qs')
    expect(getPlayerView(s, 'dredge').players[1]!.swapOffer).toBeUndefined()
    s.players[0]!.alive = false
    expect(getPlayerView(s, 'dredge').players[1]!.hand).toHaveLength(2)
  })
})

it.each(['POKER', 'JQKA'] as const)('%s plays a whole match from a fixed seed, and replays the same way', (mode) => {
  const run = (): GameState => {
    let s = createMatch(mode, seats(4), 42)
    for (let i = 0; i < 5000 && s.phase !== 'MATCH_END'; i++) s = reduce(s, { type: 'TIMEOUT' })
    return s
  }
  const s = run()
  expect(s.phase).toBe('MATCH_END')
  expect(s.players.filter((p) => p.alive).map((p) => p.id)).toEqual([s.winnerId])
  expect(run()).toEqual(s)
})
