import type { Card } from '../types.ts'

export const HAND_NAMES = ['Mậu thầu', 'Đôi', 'Thú', 'Sám', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'] as const

export type HandValue = { score: number; category: number; cards: Card[] }

const counts = new Uint8Array(15)

export function score5(cards: readonly Card[]): number {
  counts.fill(0)
  for (const c of cards) counts[c.rank as number]!++
  const ranks: number[] = []
  for (let n = 4; n >= 1; n--)
    for (let r = 14; r >= 2; r--) if (counts[r] === n) for (let k = 0; k < n; k++) ranks.push(r)
  const flush = cards.every((c) => c.suit === cards[0]!.suit)
  const top = counts[ranks[0]!]!
  const second = top < 4 ? counts[ranks[top]!]! : 1
  const wheel = top === 1 && ranks[0] === 14 && ranks[1] === 5
  const straight = wheel || (top === 1 && ranks[0]! - ranks[4]! === 4)
  let category = 0
  if (straight && flush) category = 8
  else if (top === 4) category = 7
  else if (top === 3 && second === 2) category = 6
  else if (flush) category = 5
  else if (straight) category = 4
  else if (top === 3) category = 3
  else if (top === 2) category = second === 2 ? 2 : 1
  return (wheel ? [5, 4, 3, 2, 1] : ranks).reduce((acc, r) => acc * 15 + r, category)
}

export function evaluateBest(cards: readonly Card[]): HandValue {
  let best = -1
  let pick: Card[] = []
  const n = cards.length
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const five = [cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]
            const score = score5(five)
            if (score > best) {
              best = score
              pick = five
            }
          }
  return { score: best, category: Math.floor(best / 15 ** 5), cards: pick }
}
