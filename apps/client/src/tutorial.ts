import { createMatch, pokerDeck } from '@depth/core'
import type { Card, GameState, JqkaState, Mode, PlayerAction, PlayerView, PokerState, Seat } from '@depth/core'
import type { Prefs } from './store.ts'

const COACH = 'coach'

export function tutorialState(mode: Mode, prefs: Prefs): GameState {
  const seats: Seat[] = [
    { id: 'me', name: prefs.name.trim() || 'Bạn', character: prefs.character === 'hermie' ? 'dredge' : prefs.character, isBot: false },
    { id: COACH, name: 'Hermie', character: 'hermie', isBot: true },
  ]
  const s = createMatch(mode, seats, 5)
  const [me, coach] = s.players as [GameState['players'][number], GameState['players'][number]]
  s.turnIndex = 0
  if (s.mode === 'JQKA') return jqka(s, me, coach)
  if (s.mode === 'POKER') return poker(s, me, coach)
  return s
}

function jqka(s: JqkaState, me: JqkaState['players'][number], coach: JqkaState['players'][number]): GameState {
  const c = (rank: Card['rank'], n: number, black = false): Card => ({ id: `${rank}-${n}`, rank, black })
  s.tableRank = 13
  s.log = s.log.map((e) => (e.type === 'ROUND' ? { ...e, tableRank: 13 } : e))
  me.hand = [c(13, 0, true), c(13, 1), c(13, 2), c('JOKER', 0), c(12, 1)]
  coach.hand = [c(11, 0), c(11, 1), c(11, 2), c(14, 1), c(14, 2)]
  me.floodedValve = 5
  coach.floodedValve = 5
  return s
}

function poker(s: PokerState, me: PokerState['players'][number], coach: PokerState['players'][number]): GameState {
  const order = ['S14', 'D13', 'C9', 'D7', 'D14', 'C4', 'H10', 'H14', 'C5', 'D3', 'S8', 'H6', 'S2', 'S13', 'C2']
  const deck = pokerDeck()
  const sorted = order.map((id) => deck.find((x) => x.id === id)!)
  me.hand = sorted.slice(0, 2)
  coach.hand = sorted.slice(2, 4)
  s.deck = sorted.slice(4)
  s.dealerIndex = 1
  return s
}

export function tutorialScript(v: PlayerView): PlayerAction | undefined {
  const me = v.players.find((p) => p.id === v.me)!
  if (v.phase === 'PENALTY') return undefined
  if (v.mode === 'HOLDEM') return undefined
  if (v.mode === 'JQKA') return v.plays.length < 2 ? { type: 'PLAY', playerId: v.me, cardIds: ['11-0', '11-1', '11-2'] } : undefined
  if (v.phase === 'SWAP') return { type: 'SKIP_SWAP', playerId: v.me }
  return { type: me.committed < v.currentBet ? 'CALL' : 'CHECK', playerId: v.me }
}

export function coachText(v: PlayerView): string | null {
  const me = v.players.find((p) => p.id === v.me)!
  const mine = v.players[v.turnIndex]?.id === v.me
  if (v.mode === 'HOLDEM') return null
  if (v.mode === 'JQKA') {
    if (v.phase !== 'TURN' || !mine) return null
    if (v.plays.length === 0) return 'Lá bàn là K. Bạn luôn khai là K, kể cả khi không phải. Thử nói dối: chọn lá Q (không có dấu ✓) rồi bấm Khai.'
    return 'Hermie khai 3 lá K. Bạn đang giữ gần hết K và một Joker, nên rất khó tin. Bấm LIAR!'
  }
  if (v.phase === 'SWAP') return me.swap === 'none' ? 'Lật 3 lá chung xong, bạn được đổi 1 lá. Bạn đang có đôi A: chạm lá A mới, rồi chạm lá K để có ba lá A.' : null
  if (v.phase !== 'BETTING' || !mine) return null
  if (v.street === 'PREFLOP') return 'Ai cũng cược sẵn 1 ống, tức 12,5% ngập nếu thua. Bài bạn tốt: bấm +1 để tăng cược.'
  if (v.street === 'FLOP') return 'Bạn có nhiều lá A. Cược cao ép đối thủ bỏ bài, nhưng nếu thua thì chính bạn dễ ngập hơn.'
  return 'Số % trên mỗi nút là nguy cơ ngập của bạn nếu thua với mức cược đó. Chọn một nước đi.'
}
