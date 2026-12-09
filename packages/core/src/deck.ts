import type { Card, Rank, Suit, TableRank } from './types.ts'

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C']
export const TABLE_RANKS: readonly TableRank[] = [11, 12, 13, 14]

export function pokerDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    Array.from({ length: 13 }, (_, i): Card => ({ id: `${suit}${i + 2}`, rank: (i + 2) as Rank, suit })),
  )
}

export function jqkaDeck(tableRank: TableRank): Card[] {
  const ranked = TABLE_RANKS.flatMap((rank) =>
    Array.from({ length: 6 }, (_, i): Card => ({ id: `${rank}-${i}`, rank, black: rank === tableRank && i === 0 })),
  )
  return [...ranked, { id: 'joker-0', rank: 'JOKER' }, { id: 'joker-1', rank: 'JOKER' }]
}
