export type Suit = 'C' | 'D' | 'H' | 'S'
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14
export type TableRank = 11 | 12 | 13 | 14
export type Card = { id: string; rank: Rank | 'JOKER'; suit?: Suit; black?: boolean }

export type Mode = 'POKER' | 'JQKA' | 'HOLDEM'
export type CharacterId =
  | 'dredge' | 'inka' | 'pops' | 'shank' | 'belle' | 'hermie'
  | 'vesper' | 'knuckles' | 'fig' | 'inkwell' | 'astra' | 'ledger' | 'brick' | 'book'
export type Difficulty = 'minnow' | 'barracuda' | 'leviathan'
export type Street = 'PREFLOP' | 'FLOP' | 'TURN' | 'RIVER'

export type Stats = { lies: number; liesSurvived: number; calls: number; callsRight: number; potsStolen: number; tubesBet: number; bestPot: number }

export type Player = {
  id: string
  name: string
  character: CharacterId
  isBot: boolean
  alive: boolean
  hand: Card[]
  stats: Stats
  valvesTurned: number
  floodedValve: number
  committed: number
  chips: number
  buyIns: number
  folded: boolean
  swap: 'none' | 'taken' | 'skipped'
  swapOffer: Card[]
}

export type ValveResult = 'dry' | 'flood' | 'saved'
export type Penalty = { playerId: string; tubes: number; result?: ValveResult }

export type Verdict =
  | { kind: 'LIAR_CALL'; accused: string; caller: string; honest: boolean; black: boolean; cards: Card[] }
  | { kind: 'FOLDED_OUT'; winners: string[]; won?: Record<string, number> }
  | { kind: 'SHOWDOWN'; winners: string[]; hands: { id: string; category: number; best: string[] }[]; won?: Record<string, number> }

export type BetMove = 'CHECK' | 'CALL' | 'RAISE' | 'ALL_IN' | 'FOLD'
export type GameEvent = { n: number } & (
  | { type: 'ROUND'; round: number; tableRank?: TableRank; blinds?: [number, number] }
  | { type: 'PLAY'; by: string; count: number }
  | { type: 'LIAR'; by: string; target: string }
  | { type: 'BET'; by: string; move: BetMove; total: number }
  | { type: 'SWAP'; by: string; changed: boolean }
  | { type: 'STREET'; street: Street }
  | { type: 'VERDICT' }
  | { type: 'VALVE'; by: string; result: ValveResult }
  | { type: 'BUST'; by: string }
  | { type: 'REBUY'; by: string; buyIns: number }
  | { type: 'REBUY_WAIT' }
  | { type: 'WIN'; by: string }
)
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type NewEvent = DistributiveOmit<GameEvent, 'n'>

type Base = {
  rng: readonly number[]
  round: number
  players: Player[]
  turnIndex: number
  penalties: Penalty[]
  penaltyIndex: number
  verdict?: Verdict | undefined
  winnerId?: string
  log: GameEvent[]
  eventCount: number
}
export type PokerState = Base & {
  mode: 'POKER'
  phase: 'BETTING' | 'SWAP' | 'SHOWDOWN' | 'PENALTY' | 'ROUND_END' | 'MATCH_END'
  deck: Card[]
  board: Card[]
  street: Street
  dealerIndex: number
  currentBet: number
  acted: string[]
}
export type JqkaState = Base & {
  mode: 'JQKA'
  phase: 'TURN' | 'REVEAL' | 'PENALTY' | 'ROUND_END' | 'MATCH_END'
  tableRank: TableRank
  plays: { by: string; cards: Card[] }[]
}
export type HoldemState = Base & {
  mode: 'HOLDEM'
  phase: 'BETTING' | 'SHOWDOWN' | 'ROUND_END' | 'MATCH_END'
  deck: Card[]
  board: Card[]
  street: Street
  dealerIndex: number
  currentBet: number
  minRaise: number
  acted: string[]
  waiting: boolean
}
export type GameState = PokerState | JqkaState | HoldemState

export type PokerMove =
  | { type: 'CHECK'; playerId: string }
  | { type: 'CALL'; playerId: string }
  | { type: 'RAISE'; playerId: string; amount: 1 | 2 | 3 }
  | { type: 'ALL_IN'; playerId: string }
  | { type: 'FOLD'; playerId: string }
  | { type: 'SWAP'; playerId: string; discardId: string; takeId: string }
  | { type: 'SKIP_SWAP'; playerId: string }
export type JqkaMove = { type: 'PLAY'; playerId: string; cardIds: string[] } | { type: 'CALL_LIAR'; playerId: string }
export type HoldemMove =
  | { type: 'CHECK'; playerId: string }
  | { type: 'CALL'; playerId: string }
  | { type: 'RAISE_TO'; playerId: string; total: number }
  | { type: 'ALL_IN'; playerId: string }
  | { type: 'FOLD'; playerId: string }
export type PlayerAction = PokerMove | JqkaMove | HoldemMove | { type: 'REBUY'; playerId: string } | { type: 'TURN_VALVE'; playerId: string }
export type Action = PlayerAction | { type: 'TIMEOUT' }

export type Seat = { id: string; name: string; character: CharacterId; isBot: boolean }

export class IllegalAction extends Error {}
