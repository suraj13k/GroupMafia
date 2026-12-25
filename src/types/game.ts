export type Role = 'MAFIA' | 'DOCTOR' | 'DETECTIVE' | 'VILLAGER';

export type Faction = 'MAFIA' | 'TOWN';

export type HostMode = 'auto-moderator' | 'host-and-play';

export type SpeedPreset = 'fast' | 'standard' | 'extended';

export type GamePhase =
  | 'LOBBY'
  | 'ROLE_REVEAL'
  | 'NIGHT'
  | 'DAWN'
  | 'DAY_DISCUSSION'
  | 'DAY_VOTE'
  | 'VOTE_VERDICT'
  | 'GAME_OVER';

export interface PhaseTimers {
  revealSec: number;
  nightSec: number;
  dawnSec: number;
  discussionSec: number;
  voteSec: number;
  verdictSec: number;
}

export const SPEED_PRESETS: Record<SpeedPreset, { label: string; summary: string; timers: PhaseTimers }> = {
  fast: {
    label: 'Fast',
    summary: '25s Night · 60s Day · 30s Vote',
    timers: {
      revealSec: 14,
      nightSec: 25,
      dawnSec: 8,
      discussionSec: 60,
      voteSec: 30,
      verdictSec: 8,
    },
  },
  standard: {
    label: 'Standard',
    summary: '35s Night · 120s Day · 45s Vote',
    timers: {
      revealSec: 18,
      nightSec: 35,
      dawnSec: 10,
      discussionSec: 120,
      voteSec: 45,
      verdictSec: 9,
    },
  },
  extended: {
    label: 'Extended',
    summary: '50s Night · 180s Day · 60s Vote',
    timers: {
      revealSec: 22,
      nightSec: 50,
      dawnSec: 12,
      discussionSec: 180,
      voteSec: 60,
      verdictSec: 10,
    },
  },
};

export interface RoleCounts {
  mafia: number;
  doctor: number;
  detective: number;
}

export interface RoomSettings {
  hostMode: HostMode;
  maxPlayers: number;
  speedPreset: SpeedPreset;
  roleCounts: RoleCounts;
  autoScaleRoles: boolean;
  revealRoleOnDeath: boolean;
  allowConsecutiveProtect: boolean;
  voiceNarrationEnabled: boolean;
  sfxEnabled: boolean;
}

export interface PlayerRecord {
  playerId: string;
  name: string;
  role: Role | null;
  alive: boolean;
  connected: boolean;
  ready: boolean;
  isHostPlayer: boolean;
  joinedAt: number;
  eliminatedRound: number | null;
  eliminatedBy: 'MAFIA' | 'VOTE' | null;
}

export interface PlayerPublic {
  playerId: string;
  name: string;
  alive: boolean;
  connected: boolean;
  ready: boolean;
  isHostPlayer: boolean;
  revealedRole: Role | null;
  eliminatedRound: number | null;
  eliminatedBy: 'MAFIA' | 'VOTE' | null;
}

export interface DetectiveResult {
  round: number;
  targetId: string;
  targetName: string;
  isMafia: boolean;
}

export interface ChronicleEntry {
  id: string;
  round: number;
  phase: GamePhase;
  headline: string;
  secretDetail?: string;
  timestamp: number;
}

export interface NightActionsState {
  mafiaVotes: Record<string, string>; // mafiaPlayerId -> targetId
  doctorSaves: Record<string, string>; // doctorPlayerId -> targetId
  detectiveChecks: Record<string, string>; // detectivePlayerId -> targetId
  lastProtectedByDoctor: Record<string, string>; // doctorPlayerId -> lastRoundTargetId
  decoyTaps: Record<string, boolean>; // villagerId -> tapped
  allRolesLockedAt: number | null;
}

export interface VoteTallyItem {
  targetId: string; // playerId or 'ABSTAIN'
  count: number;
  voters: string[]; // player names
}

export interface AuthoritativeRoomState {
  roomCode: string;
  peerId: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  remainingMsWhenPaused: number | null;
  isPaused: boolean;
  winner: Faction | null;
  settings: RoomSettings;
  players: PlayerRecord[];
  nightActions: NightActionsState;
  detectiveHistory: Record<string, DetectiveResult[]>; // detectivePlayerId -> results
  dayVotes: Record<string, string>; // voterId -> targetId | 'ABSTAIN'
  readyToVoteIds: string[];
  lastDawnHeadline: string;
  lastVerdictHeadline: string;
  lastAnnouncementText: string;
  chronicle: ChronicleEntry[];
}

export interface ClientPrivateSlice {
  playerId: string;
  name: string;
  role: Role | null;
  alive: boolean;
  ready: boolean;
  mafiaPeers: { playerId: string; name: string; alive: boolean }[];
  mafiaDraftVotes: Record<string, string>; // mafiaPlayerId -> targetId (only sent to Mafia)
  detectiveHistory: DetectiveResult[];
  lastProtectedTargetId: string | null;
  myNightTargetId: string | null;
  myDayVoteTargetId: string | null;
  myReadyToVote: boolean;
  myDecoyTapped: boolean;
}

export interface ClientStateSnapshot {
  roomCode: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  serverNow: number;
  isPaused: boolean;
  remainingMsWhenPaused: number | null;
  winner: Faction | null;
  hostMode: HostMode;
  maxPlayers: number;
  roleSummary: {
    mafia: number;
    doctor: number;
    detective: number;
    villager: number;
  };
  revealRoleOnDeath: boolean;
  allowConsecutiveProtect: boolean;
  players: PlayerPublic[];
  voteTallies: VoteTallyItem[];
  totalVotesCast: number;
  totalAliveCount: number;
  readyToVoteCount: number;
  nightProgress: {
    submittedCount: number;
    expectedCount: number;
  };
  lastDawnHeadline: string;
  lastVerdictHeadline: string;
  publicChronicle: {
    id: string;
    round: number;
    phase: GamePhase;
    headline: string;
    secretDetail?: string;
    timestamp: number;
  }[];
  self: ClientPrivateSlice | null;
}

export type ClientMessage =
  | { type: 'JOIN'; playerId: string; name: string }
  | { type: 'PING'; playerId: string; sentAt: number }
  | { type: 'ROLE_READY'; playerId: string }
  | { type: 'NIGHT_ACTION'; playerId: string; targetId: string }
  | { type: 'VILLAGER_DECOY'; playerId: string }
  | { type: 'READY_TO_VOTE'; playerId: string; ready: boolean }
  | { type: 'DAY_VOTE'; playerId: string; targetId: string };

export type HostMessage =
  | { type: 'STATE_SYNC'; snapshot: ClientStateSnapshot }
  | { type: 'PONG'; sentAt: number }
  | { type: 'JOIN_REJECTED'; reason: string }
  | { type: 'KICKED'; reason: string }
  | { type: 'ROOM_CLOSED'; reason: string };

const assetPath = (relativePath: string): string =>
  `${import.meta.env.BASE_URL}${relativePath.replace(/^\/+/, '')}`;

export const ROLE_META: Record<
  Role,
  {
    name: string;
    faction: Faction;
    shortTitle: string;
    objective: string;
    nightInstruction: string;
    imageUrl: string;
    accentHex: string;
    borderClass: string;
    textClass: string;
  }
> = {
  MAFIA: {
    name: 'Mafia',
    faction: 'MAFIA',
    shortTitle: 'Syndicate',
    objective: 'Outnumber the Town without being exposed during Day trials.',
    nightInstruction: 'Coordinate quietly with your Syndicate partners and select one patron to eliminate.',
    imageUrl: assetPath('src/assets/images/role_card_mafia_1798170181474.jpg'),
    accentHex: '#B91C1C',
    borderClass: 'border-[#B91C1C]/60',
    textClass: 'text-[#F87171]',
  },
  DOCTOR: {
    name: 'Doctor',
    faction: 'TOWN',
    shortTitle: 'Town Healer',
    objective: 'Keep innocent patrons alive until every Mafia member is caught.',
    nightInstruction: 'Choose one player to watch over tonight. If the Syndicate strikes them, they survive.',
    imageUrl: assetPath('src/assets/images/role_card_doctor_1798170183366.jpg'),
    accentHex: '#10B981',
    borderClass: 'border-[#10B981]/50',
    textClass: 'text-[#34D399]',
  },
  DETECTIVE: {
    name: 'Detective',
    faction: 'TOWN',
    shortTitle: 'Investigator',
    objective: 'Uncover hidden Syndicate members and guide the Town vote.',
    nightInstruction: 'Investigate one patron tonight. Their alignment arrives in your private case file at Dawn.',
    imageUrl: assetPath('src/assets/images/role_card_detective_1798170182981.jpg'),
    accentHex: '#D97706',
    borderClass: 'border-[#D97706]/60',
    textClass: 'text-[#FBBF24]',
  },
  VILLAGER: {
    name: 'Villager',
    faction: 'TOWN',
    shortTitle: 'Speakeasy Patron',
    objective: 'Read alibis, spot contradictions, and vote out every Mafia member.',
    nightInstruction: 'Maintain your alibi while the night unfolds. You may tap quietly so neighbors hear nothing unusual.',
    imageUrl: assetPath('src/assets/images/role_card_villager_1798170183685.jpg'),
    accentHex: '#C9A66B',
    borderClass: 'border-[#C9A66B]/45',
    textClass: 'text-[#DDBB80]',
  },
};

export const BACKDROP_IMAGE_URL = assetPath('src/assets/images/speakeasy_table_backdrop_1798170181511.jpg');

export function computeRecommendedRoleCounts(playerCount: number): RoleCounts {
  const n = Math.max(4, Math.min(25, playerCount));
  if (n <= 5) return { mafia: 1, doctor: 1, detective: 1 };
  if (n <= 8) return { mafia: 2, doctor: 1, detective: 1 };
  if (n <= 12) return { mafia: 3, doctor: 1, detective: 1 };
  if (n <= 16) return { mafia: 4, doctor: 2, detective: 2 };
  if (n <= 20) return { mafia: 5, doctor: 2, detective: 2 };
  return { mafia: 6, doctor: 2, detective: 2 };
}

export function clampRoleCounts(counts: RoleCounts, playerCount: number): RoleCounts {
  const n = Math.max(4, Math.min(25, playerCount));
  const maxMafia = Math.max(1, Math.floor((n - 1) / 2));
  const mafia = Math.max(1, Math.min(maxMafia, counts.mafia));
  const remainingAfterMafia = Math.max(0, n - mafia);
  const doctor = Math.max(0, Math.min(Math.min(3, remainingAfterMafia), counts.doctor));
  const remainingAfterDoctor = Math.max(0, remainingAfterMafia - doctor);
  const detective = Math.max(0, Math.min(Math.min(3, remainingAfterDoctor), counts.detective));
  return { mafia, doctor, detective };
}
