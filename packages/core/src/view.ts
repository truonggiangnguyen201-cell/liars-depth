import { jqkaRisk, pokerRisk } from './valves.ts'
import { blindsAt } from './holdem/reducer.ts'
import type { Card, GameEvent, GameState, HoldemState, JqkaState, Penalty, Player, PokerState, Stats, Verdict } from './types.ts'

export type SeatView = Omit<Player, 'hand' | 'floodedValve' | 'swapOffer' | 'stats'> & {
  handCount: number
  risk: number
  hand?: Card[]
  swapOffer?: Card[]
  stats?: Stats
}
type ViewBase = {
  me: string
  round: number
  players: SeatView[]
  turnIndex: number
  penalties: Penalty[]
  penaltyIndex: number
  verdict?: Verdict | undefined
  winnerId?: string | undefined
  log: GameEvent[]
}
export type PokerView = ViewBase & Pick<PokerState, 'mode' | 'phase' | 'board' | 'street' | 'dealerIndex' | 'currentBet'>
export type JqkaView = ViewBase & Pick<JqkaState, 'mode' | 'phase' | 'tableRank'> & { plays: { by: string; count: number }[] }
export type HoldemView = ViewBase & Pick<HoldemState, 'mode' | 'phase' | 'board' | 'street' | 'dealerIndex' | 'currentBet' | 'minRaise' | 'acted' | 'waiting'> & { blinds: [number, number] }
export type PlayerView = PokerView | JqkaView | HoldemView

export function getPlayerView(s: GameState, me: string): PlayerView {
  const viewer = s.players.find((p) => p.id === me)
  const ghost = viewer !== undefined && !viewer.alive && s.mode !== 'HOLDEM'
  const shown = s.verdict?.kind === 'SHOWDOWN' ? s.verdict.hands.map((h) => h.id) : []
  const players = s.players.map((p): SeatView => {
    const { hand, floodedValve: _, swapOffer, stats, ...open } = p
    const own = p.id === me
    return {
      ...open,
      handCount: hand.length,
      risk: s.mode === 'JQKA' ? jqkaRisk(p) : s.mode === 'POKER' ? pokerRisk(p.committed) : 0,
      ...(own || ghost || shown.includes(p.id) ? { hand } : {}),
      ...(own ? { swapOffer } : {}),
      ...(s.phase === 'MATCH_END' ? { stats } : {}),
    }
  })
  const base: ViewBase = {
    me, players, round: s.round, turnIndex: s.turnIndex, penalties: s.penalties, penaltyIndex: s.penaltyIndex,
    verdict: s.verdict, winnerId: s.winnerId, log: s.log,
  }
  if (s.mode === 'POKER') return { ...base, mode: s.mode, phase: s.phase, board: s.board, street: s.street, dealerIndex: s.dealerIndex, currentBet: s.currentBet }
  if (s.mode === 'HOLDEM') {
    const { mode, phase, board, street, dealerIndex, currentBet, minRaise, acted, waiting } = s
    return { ...base, mode, phase, board, street, dealerIndex, currentBet, minRaise, acted, waiting, blinds: blindsAt(s.round) }
  }
  return { ...base, mode: s.mode, phase: s.phase, tableRank: s.tableRank, plays: s.plays.map((p) => ({ by: p.by, count: p.cards.length })) }
}
