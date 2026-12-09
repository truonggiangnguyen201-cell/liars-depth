import type { CharacterId, Difficulty, Mode } from '@depth/core'

export type LobbySeat = { id: string; name: string; character: CharacterId; online: boolean }
export type LobbyState = { code: string; hostId: string; mode: Mode; difficulty: Difficulty; bots: number; seats: LobbySeat[]; started: boolean }
export type LobbyConfig = { mode: Mode; difficulty: Difficulty; bots: number }
