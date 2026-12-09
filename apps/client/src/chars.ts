import type { CharacterId, Difficulty } from '@depth/core'

export const CHARACTERS: Record<CharacterId, { name: string; trait: string; color: string; pitch: number }> = {
  dredge: { name: 'Dredge', trait: 'Nhà cái trầm lặng, cười nhếch', color: '#2EE6C8', pitch: 85 },
  inka: { name: 'Madame Inka', trait: 'Quý phái và thao túng', color: '#B98AE0', pitch: 210 },
  pops: { name: 'Pops', trait: 'Nóng tính, hay hoảng', color: '#E5B33C', pitch: 260 },
  shank: { name: 'Shank', trait: 'Lạnh lùng, kiệm lời', color: '#7C8BE8', pitch: 110 },
  belle: { name: 'Coral Belle', trait: 'Ca sĩ phòng trà tinh quái', color: '#FF8A7A', pitch: 300 },
  hermie: { name: 'Hermie', trait: 'Lắm lời, láu cá', color: '#B7C46A', pitch: 180 },
  vesper: { name: 'Vesper', trait: 'Cá sư tử quyến rũ, đầy nọc độc', color: '#E07A8C', pitch: 240 },
  knuckles: { name: 'Knuckles', trait: 'Tôm tít bịp bợm, đấm rất đau', color: '#FF9A4A', pitch: 205 },
  fig: { name: 'Prof. Fig', trait: 'Giáo sư ốc anh vũ, tính từng xác suất', color: '#E3A06B', pitch: 140 },
  inkwell: { name: 'Agent Inkwell', trait: 'Mực nang điệp viên, soi từng cử chỉ', color: '#5FCFC0', pitch: 125 },
  astra: { name: 'Madame Astra', trait: 'Sứa xem bói, cười như biết trước', color: '#C9A2FF', pitch: 285 },
  ledger: { name: 'Ledger', trait: 'Cá giọt chủ nhà băng, đếm từng chip', color: '#F2A0B0', pitch: 95 },
  brick: { name: 'Brick', trait: 'Cá mập búa gác cửa, ít nói', color: '#7FA3C8', pitch: 75 },
  book: { name: 'The Book', trait: 'Bọ biển đòi nợ, ghi sổ mọi lần bịp', color: '#B9A6D6', pitch: 160 },
}
export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[]

export const LEVELS: Record<Difficulty, { name: string; hint: string }> = {
  minnow: { name: 'Minnow', hint: 'Dễ' },
  barracuda: { name: 'Barracuda', hint: 'Vừa' },
  leviathan: { name: 'Leviathan', hint: 'Khó' },
}

export const EMOTES = ['emote_wary', 'emote_smug', 'emote_scared', 'emote_dead'] as const
export type Emote = (typeof EMOTES)[number]
export const EMOTE_NAMES: Record<Emote, string> = { emote_wary: 'Nghi ngờ', emote_smug: 'Tự tin', emote_scared: 'Run sợ', emote_dead: 'Xong rồi' }

export type Mood = 'calm' | 'wary' | 'panic' | 'laugh' | 'ghost'
export const portrait = (c: CharacterId, mood: Mood): string => `art/char_${c}_${mood}.png`
export const RANK_LABEL: Record<string, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', JOKER: 'Joker' }
export const rankLabel = (r: number | 'JOKER'): string => RANK_LABEL[r] ?? String(r)
export const percent = (p: number): string => `${(Math.round(p * 1000) / 10).toLocaleString('vi-VN')}%`
