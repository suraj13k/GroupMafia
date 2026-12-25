import {
  AuthoritativeRoomState,
  ChronicleEntry,
  ClientPrivateSlice,
  ClientStateSnapshot,
  Faction,
  HostMode,
  PlayerPublic,
  PlayerRecord,
  Role,
  RoleCounts,
  RoomSettings,
  SPEED_PRESETS,
  SpeedPreset,
  VoteTallyItem,
  clampRoleCounts,
  computeRecommendedRoleCounts,
} from '../types/game';
import { NoirSoundCue } from './audioNarrator';

export const PEER_PREFIX = 'velvet-alibi-';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_PREFIX}${code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
}

export interface EngineTransitionEffect {
  cue?: NoirSoundCue;
  narration?: string;
}

export function createInitialRoomState(roomCode: string): AuthoritativeRoomState {
  const settings: RoomSettings = {
    hostMode: 'auto-moderator',
    maxPlayers: 25,
    speedPreset: 'standard',
    roleCounts: computeRecommendedRoleCounts(6),
    autoScaleRoles: true,
    revealRoleOnDeath: true,
    allowConsecutiveProtect: false,
    voiceNarrationEnabled: true,
    sfxEnabled: true,
  };

  return {
    roomCode,
    peerId: roomCodeToPeerId(roomCode),
    phase: 'LOBBY',
    round: 0,
    phaseEndsAt: null,
    remainingMsWhenPaused: null,
    isPaused: false,
    winner: null,
    settings,
    players: [],
    nightActions: {
      mafiaVotes: {},
      doctorSaves: {},
      detectiveChecks: {},
      lastProtectedByDoctor: {},
      decoyTaps: {},
      allRolesLockedAt: null,
    },
    detectiveHistory: {},
    dayVotes: {},
    readyToVoteIds: [],
    lastDawnHeadline: '',
    lastVerdictHeadline: '',
    lastAnnouncementText: '',
    chronicle: [],
  };
}

function makeChronicleId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function syncRoleCountsIfAuto(state: AuthoritativeRoomState): void {
  const effectiveCount = Math.max(4, state.players.length);
  if (state.settings.autoScaleRoles) {
    state.settings.roleCounts = computeRecommendedRoleCounts(effectiveCount);
  } else {
    state.settings.roleCounts = clampRoleCounts(state.settings.roleCounts, effectiveCount);
  }
}

export function setHostMode(
  state: AuthoritativeRoomState,
  mode: HostMode,
  hostPlayerId: string,
  hostDisplayName: string
): void {
  if (state.phase !== 'LOBBY') return;

  if (mode === 'auto-moderator') {
    state.settings.hostMode = 'auto-moderator';
    // Strictly remove host from player roster so host cannot play
    state.players = state.players.filter((p) => !p.isHostPlayer);
  } else {
    const existing = state.players.find((p) => p.isHostPlayer);
    const trimmed = hostDisplayName.trim() || 'Host';
    if (existing) {
      state.settings.hostMode = 'host-and-play';
      existing.name = trimmed;
      existing.connected = true;
    } else if (state.players.length < state.settings.maxPlayers) {
      state.settings.hostMode = 'host-and-play';
      state.players.unshift({
        playerId: hostPlayerId,
        name: trimmed,
        role: null,
        alive: true,
        connected: true,
        ready: false,
        isHostPlayer: true,
        joinedAt: Date.now(),
        eliminatedRound: null,
        eliminatedBy: null,
      });
    } else {
      return;
    }
  }
  syncRoleCountsIfAuto(state);
}

export function updateHostPlayerName(state: AuthoritativeRoomState, hostDisplayName: string): void {
  if (state.phase !== 'LOBBY' || state.settings.hostMode !== 'host-and-play') return;
  const hostPlayer = state.players.find((p) => p.isHostPlayer);
  if (hostPlayer) {
    hostPlayer.name = hostDisplayName.trim() || 'Host';
  }
}

export function upsertPlayer(
  state: AuthoritativeRoomState,
  playerId: string,
  rawName: string
): { accepted: boolean; reason?: string; reconnected?: boolean } {
  const trimmedName = rawName.trim().slice(0, 22) || 'Patron';

  const existing = state.players.find((p) => p.playerId === playerId);
  if (existing) {
    existing.connected = true;
    if (state.phase === 'LOBBY') {
      existing.name = trimmedName;
    }
    return { accepted: true, reconnected: true };
  }

  if (state.phase !== 'LOBBY') {
    return { accepted: false, reason: 'This match is already in progress. Wait for the next round.' };
  }

  if (state.players.length >= state.settings.maxPlayers) {
    return { accepted: false, reason: `Room is full (${state.settings.maxPlayers}/${state.settings.maxPlayers} players).` };
  }

  // Deduplicate display name cleanly if two patrons type the exact same name
  let uniqueName = trimmedName;
  let suffix = 2;
  while (state.players.some((p) => p.name.toLowerCase() === uniqueName.toLowerCase())) {
    uniqueName = `${trimmedName.slice(0, 19)} ${suffix}`;
    suffix++;
  }

  state.players.push({
    playerId,
    name: uniqueName,
    role: null,
    alive: true,
    connected: true,
    ready: false,
    isHostPlayer: false,
    joinedAt: Date.now(),
    eliminatedRound: null,
    eliminatedBy: null,
  });

  syncRoleCountsIfAuto(state);
  return { accepted: true, reconnected: false };
}

export function markPlayerDisconnected(state: AuthoritativeRoomState, playerId: string): void {
  const player = state.players.find((p) => p.playerId === playerId);
  if (player && !player.isHostPlayer) {
    player.connected = false;
  }
}

export function removePlayer(state: AuthoritativeRoomState, playerId: string): EngineTransitionEffect | null {
  const idx = state.players.findIndex((p) => p.playerId === playerId);
  if (idx === -1) return null;
  if (state.players[idx].isHostPlayer) return null;

  if (state.phase === 'LOBBY') {
    state.players.splice(idx, 1);
    syncRoleCountsIfAuto(state);
    return null;
  }

  // Mid-game removal marks player eliminated to preserve chronicle integrity
  const target = state.players[idx];
  target.alive = false;
  target.connected = false;
  target.eliminatedRound = state.round;
  target.eliminatedBy = 'VOTE';
  delete state.dayVotes[playerId];
  state.readyToVoteIds = state.readyToVoteIds.filter((id) => id !== playerId);

  return checkWinCondition(state);
}

export function updateRoleCounts(state: AuthoritativeRoomState, counts: RoleCounts): void {
  if (state.phase !== 'LOBBY') return;
  state.settings.autoScaleRoles = false;
  state.settings.roleCounts = clampRoleCounts(counts, Math.max(4, state.players.length));
}

export function resetRoleCountsToAuto(state: AuthoritativeRoomState): void {
  if (state.phase !== 'LOBBY') return;
  state.settings.autoScaleRoles = true;
  state.settings.roleCounts = computeRecommendedRoleCounts(Math.max(4, state.players.length));
}

export function updateSpeedPreset(state: AuthoritativeRoomState, preset: SpeedPreset): void {
  state.settings.speedPreset = preset;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getEffectiveRoleSummary(state: AuthoritativeRoomState): {
  mafia: number;
  doctor: number;
  detective: number;
  villager: number;
} {
  const total = Math.max(4, state.players.length);
  const clamped = clampRoleCounts(state.settings.roleCounts, total);
  const villager = Math.max(0, total - clamped.mafia - clamped.doctor - clamped.detective);
  return {
    mafia: clamped.mafia,
    doctor: clamped.doctor,
    detective: clamped.detective,
    villager,
  };
}

export function startGame(state: AuthoritativeRoomState): EngineTransitionEffect | { error: string } {
  if (state.players.length < 4) {
    return { error: 'At least 4 players must join before dealing roles.' };
  }
  if (state.players.length > state.settings.maxPlayers) {
    return { error: `Maximum ${state.settings.maxPlayers} players supported.` };
  }

  const counts = clampRoleCounts(state.settings.roleCounts, state.players.length);
  const villagerCount = Math.max(0, state.players.length - counts.mafia - counts.doctor - counts.detective);

  const deck: Role[] = [
    ...Array<Role>(counts.mafia).fill('MAFIA'),
    ...Array<Role>(counts.doctor).fill('DOCTOR'),
    ...Array<Role>(counts.detective).fill('DETECTIVE'),
    ...Array<Role>(villagerCount).fill('VILLAGER'),
  ];

  const shuffledRoles = shuffle(deck);

  state.players.forEach((player, i) => {
    player.role = shuffledRoles[i];
    player.alive = true;
    player.ready = false;
    player.eliminatedRound = null;
    player.eliminatedBy = null;
  });

  state.round = 1;
  state.winner = null;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.detectiveHistory = {};
  state.dayVotes = {};
  state.readyToVoteIds = [];
  state.lastDawnHeadline = '';
  state.lastVerdictHeadline = '';
  state.chronicle = [];
  state.nightActions = {
    mafiaVotes: {},
    doctorSaves: {},
    detectiveChecks: {},
    lastProtectedByDoctor: {},
    decoyTaps: {},
    allRolesLockedAt: null,
  };

  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'ROLE_REVEAL';
  state.phaseEndsAt = Date.now() + timers.revealSec * 1000;

  const narration =
    'Welcome to Velvet Alibi. Secret dossiers have been dealt. Glance privately at your phone, memorize your identity, and hide your card when ready.';
  state.lastAnnouncementText = narration;

  return { cue: 'card', narration };
}

export function returnToLobby(state: AuthoritativeRoomState): EngineTransitionEffect {
  state.phase = 'LOBBY';
  state.round = 0;
  state.phaseEndsAt = null;
  state.remainingMsWhenPaused = null;
  state.isPaused = false;
  state.winner = null;
  state.dayVotes = {};
  state.readyToVoteIds = [];
  state.detectiveHistory = {};
  state.lastDawnHeadline = '';
  state.lastVerdictHeadline = '';
  state.lastAnnouncementText = '';
  state.chronicle = [];
  state.nightActions = {
    mafiaVotes: {},
    doctorSaves: {},
    detectiveChecks: {},
    lastProtectedByDoctor: {},
    decoyTaps: {},
    allRolesLockedAt: null,
  };

  state.players.forEach((p) => {
    p.role = null;
    p.alive = true;
    p.ready = false;
    p.eliminatedRound = null;
    p.eliminatedBy = null;
  });

  // Clean out disconnected ghosts when returning to Lobby
  state.players = state.players.filter((p) => p.connected || p.isHostPlayer);
  syncRoleCountsIfAuto(state);

  return { cue: 'card' };
}

export function handleRoleReady(state: AuthoritativeRoomState, playerId: string): EngineTransitionEffect | null {
  if (state.phase !== 'ROLE_REVEAL') return null;
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;
  player.ready = true;

  const connectedPlayers = state.players.filter((p) => p.connected);
  if (connectedPlayers.length > 0 && connectedPlayers.every((p) => p.ready)) {
    return enterNightPhase(state);
  }
  return null;
}

export function enterNightPhase(state: AuthoritativeRoomState): EngineTransitionEffect {
  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'NIGHT';
  state.phaseEndsAt = Date.now() + timers.nightSec * 1000;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.dayVotes = {};
  state.readyToVoteIds = [];

  state.nightActions.mafiaVotes = {};
  state.nightActions.doctorSaves = {};
  state.nightActions.detectiveChecks = {};
  state.nightActions.decoyTaps = {};
  state.nightActions.allRolesLockedAt = null;

  const narration = `Night ${state.round} falls over the speakeasy. Everyone, keep your eyes on your own glass. Mafia, Doctor, and Detective, quietly submit your moves.`;
  state.lastAnnouncementText = narration;

  return { cue: 'nightfall', narration };
}

function computeNightExpectedAndSubmitted(state: AuthoritativeRoomState): {
  submittedCount: number;
  expectedCount: number;
} {
  const activeNightPlayers = state.players.filter(
    (p) => p.alive && p.connected && (p.role === 'MAFIA' || p.role === 'DOCTOR' || p.role === 'DETECTIVE')
  );
  let submitted = 0;
  for (const p of activeNightPlayers) {
    if (p.role === 'MAFIA' && state.nightActions.mafiaVotes[p.playerId]) submitted++;
    if (p.role === 'DOCTOR' && state.nightActions.doctorSaves[p.playerId]) submitted++;
    if (p.role === 'DETECTIVE' && state.nightActions.detectiveChecks[p.playerId]) submitted++;
  }
  return { submittedCount: submitted, expectedCount: activeNightPlayers.length };
}

export function handleNightAction(
  state: AuthoritativeRoomState,
  playerId: string,
  targetId: string
): void {
  if (state.phase !== 'NIGHT') return;
  const actor = state.players.find((p) => p.playerId === playerId && p.alive);
  const target = state.players.find((p) => p.playerId === targetId && p.alive);
  if (!actor || !target) return;

  if (actor.role === 'MAFIA') {
    // Mafia cannot target fellow Mafia
    if (target.role === 'MAFIA') return;
    state.nightActions.mafiaVotes[playerId] = targetId;
  } else if (actor.role === 'DOCTOR') {
    if (
      !state.settings.allowConsecutiveProtect &&
      state.nightActions.lastProtectedByDoctor[playerId] === targetId
    ) {
      return;
    }
    state.nightActions.doctorSaves[playerId] = targetId;
  } else if (actor.role === 'DETECTIVE') {
    if (targetId === playerId) return;
    state.nightActions.detectiveChecks[playerId] = targetId;
  } else {
    return;
  }

  const { submittedCount, expectedCount } = computeNightExpectedAndSubmitted(state);
  if (expectedCount > 0 && submittedCount >= expectedCount && !state.nightActions.allRolesLockedAt) {
    // Wait a subtle 2.5s grace window so neighbors cannot tell who pressed last
    state.nightActions.allRolesLockedAt = Date.now() + 2500;
  }
}

export function handleVillagerDecoy(state: AuthoritativeRoomState, playerId: string): void {
  if (state.phase !== 'NIGHT') return;
  const actor = state.players.find((p) => p.playerId === playerId && p.alive && p.role === 'VILLAGER');
  if (!actor) return;
  state.nightActions.decoyTaps[playerId] = true;
}

export function resolveNightToDawn(state: AuthoritativeRoomState): EngineTransitionEffect {
  // 1. Determine Mafia target via plurality vote
  const mafiaTally: Record<string, number> = {};
  for (const [, targetId] of Object.entries(state.nightActions.mafiaVotes)) {
    mafiaTally[targetId] = (mafiaTally[targetId] || 0) + 1;
  }

  let mafiaTargetId: string | null = null;
  const tallyEntries = Object.entries(mafiaTally);
  if (tallyEntries.length > 0) {
    const maxVotes = Math.max(...tallyEntries.map(([, c]) => c));
    const topTargets = tallyEntries.filter(([, c]) => c === maxVotes).map(([id]) => id);
    mafiaTargetId = topTargets[Math.floor(Math.random() * topTargets.length)];
  }

  // 2. Collect Doctor protections and update consecutive-protection tracker
  const protectedIds = new Set<string>();
  const nextLastProtected: Record<string, string> = {};
  for (const [docId, targetId] of Object.entries(state.nightActions.doctorSaves)) {
    protectedIds.add(targetId);
    nextLastProtected[docId] = targetId;
  }
  state.nightActions.lastProtectedByDoctor = nextLastProtected;

  // 3. Process Detective investigations (private results only)
  const detectiveSecretNotes: string[] = [];
  for (const [detId, targetId] of Object.entries(state.nightActions.detectiveChecks)) {
    const detective = state.players.find((p) => p.playerId === detId);
    const target = state.players.find((p) => p.playerId === targetId);
    if (detective && target) {
      const isMafia = target.role === 'MAFIA';
      if (!state.detectiveHistory[detId]) {
        state.detectiveHistory[detId] = [];
      }
      state.detectiveHistory[detId].push({
        round: state.round,
        targetId: target.playerId,
        targetName: target.name,
        isMafia,
      });
      detectiveSecretNotes.push(
        `Detective ${detective.name} investigated ${target.name} (${isMafia ? 'Mafia' : 'Innocent'}).`
      );
    }
  }

  // 4. Resolve Mafia strike vs Doctor protection
  const victim = mafiaTargetId ? state.players.find((p) => p.playerId === mafiaTargetId && p.alive) : null;
  let headline = '';
  let secretParts: string[] = [];

  if (victim && protectedIds.has(victim.playerId)) {
    headline = 'Dawn breaks over an intact lounge. The Syndicate struck in the dark, but the Doctor intervened in time.';
    secretParts.push(`Mafia targeted ${victim.name}, but the Doctor saved them.`);
  } else if (victim) {
    victim.alive = false;
    victim.eliminatedRound = state.round;
    victim.eliminatedBy = 'MAFIA';
    const roleClause = state.settings.revealRoleOnDeath && victim.role
      ? ` Their dossier revealed they were a ${victim.role.charAt(0) + victim.role.slice(1).toLowerCase()}.`
      : '';
    headline = `Dawn breaks with grim news. ${victim.name} was eliminated overnight.${roleClause}`;
    secretParts.push(`Mafia eliminated ${victim.name} (${victim.role}).`);
  } else {
    headline = 'Dawn breaks quietly. No one was targeted during the night.';
    secretParts.push('Mafia did not finalize a target.');
  }

  if (protectedIds.size > 0 && (!victim || !protectedIds.has(victim.playerId))) {
    const savedNames = Array.from(protectedIds)
      .map((id) => state.players.find((p) => p.playerId === id)?.name)
      .filter(Boolean);
    if (savedNames.length > 0) {
      secretParts.push(`Doctor watched over ${savedNames.join(', ')}.`);
    }
  }
  secretParts = [...secretParts, ...detectiveSecretNotes];

  state.lastDawnHeadline = headline;
  const entry: ChronicleEntry = {
    id: makeChronicleId(),
    round: state.round,
    phase: 'DAWN',
    headline,
    secretDetail: secretParts.join(' '),
    timestamp: Date.now(),
  };
  state.chronicle.unshift(entry);

  // Check immediate victory after Night elimination
  const winEffect = checkWinCondition(state);
  if (winEffect) {
    return winEffect;
  }

  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'DAWN';
  state.phaseEndsAt = Date.now() + timers.dawnSec * 1000;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.lastAnnouncementText = headline;

  return { cue: 'dawn', narration: headline };
}

export function enterDayDiscussion(state: AuthoritativeRoomState): EngineTransitionEffect {
  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'DAY_DISCUSSION';
  state.phaseEndsAt = Date.now() + timers.discussionSec * 1000;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.readyToVoteIds = [];

  const narration = `Day ${state.round} discussion is open. Share your alibis, question suspects, and tap Ready to Vote when the table wants a ballot.`;
  state.lastAnnouncementText = narration;

  return { cue: 'card', narration };
}

export function handleReadyToVote(
  state: AuthoritativeRoomState,
  playerId: string,
  ready: boolean
): EngineTransitionEffect | null {
  if (state.phase !== 'DAY_DISCUSSION') return null;
  const player = state.players.find((p) => p.playerId === playerId && p.alive);
  if (!player) return null;

  if (ready) {
    if (!state.readyToVoteIds.includes(playerId)) {
      state.readyToVoteIds.push(playerId);
    }
  } else {
    state.readyToVoteIds = state.readyToVoteIds.filter((id) => id !== playerId);
  }

  const aliveConnected = state.players.filter((p) => p.alive && p.connected);
  const majorityThreshold = Math.ceil(aliveConnected.length / 2);
  if (aliveConnected.length > 0 && state.readyToVoteIds.length >= majorityThreshold) {
    return enterDayVote(state);
  }
  return null;
}

export function enterDayVote(state: AuthoritativeRoomState): EngineTransitionEffect {
  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'DAY_VOTE';
  state.phaseEndsAt = Date.now() + timers.voteSec * 1000;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.dayVotes = {};

  const narration = 'Time to cast your ballots. Select a suspect on your phone, or abstain before the gavel drops.';
  state.lastAnnouncementText = narration;

  return { cue: 'gavel', narration };
}

export function handleDayVote(
  state: AuthoritativeRoomState,
  voterId: string,
  targetId: string
): EngineTransitionEffect | null {
  if (state.phase !== 'DAY_VOTE') return null;
  const voter = state.players.find((p) => p.playerId === voterId && p.alive);
  if (!voter) return null;

  if (targetId !== 'ABSTAIN') {
    const target = state.players.find((p) => p.playerId === targetId && p.alive);
    if (!target) return null;
  }

  state.dayVotes[voterId] = targetId;

  const aliveConnected = state.players.filter((p) => p.alive && p.connected);
  const allVoted = aliveConnected.length > 0 && aliveConnected.every((p) => Boolean(state.dayVotes[p.playerId]));
  if (allVoted) {
    return resolveDayVote(state);
  }
  return null;
}

export function computeVoteTallies(state: AuthoritativeRoomState): VoteTallyItem[] {
  const map = new Map<string, string[]>();
  for (const [voterId, targetId] of Object.entries(state.dayVotes)) {
    const voter = state.players.find((p) => p.playerId === voterId);
    if (!voter || !voter.alive) continue;
    const list = map.get(targetId) || [];
    list.push(voter.name);
    map.set(targetId, list);
  }

  return Array.from(map.entries())
    .map(([targetId, voters]) => ({
      targetId,
      count: voters.length,
      voters,
    }))
    .sort((a, b) => b.count - a.count);
}

export function resolveDayVote(state: AuthoritativeRoomState): EngineTransitionEffect {
  const tallies = computeVoteTallies(state);
  const abstainEntry = tallies.find((t) => t.targetId === 'ABSTAIN');
  const abstainCount = abstainEntry ? abstainEntry.count : 0;
  const suspectTallies = tallies.filter((t) => t.targetId !== 'ABSTAIN');

  let eliminated: PlayerRecord | null = null;
  let headline = '';

  if (suspectTallies.length === 0) {
    headline = 'The room declined to accuse anyone. No one is eliminated today.';
  } else {
    const top = suspectTallies[0];
    const secondCount = suspectTallies.length > 1 ? suspectTallies[1].count : 0;
    if (top.count > secondCount && top.count > abstainCount) {
      const target = state.players.find((p) => p.playerId === top.targetId && p.alive) || null;
      if (target) {
        target.alive = false;
        target.eliminatedRound = state.round;
        target.eliminatedBy = 'VOTE';
        eliminated = target;
        const roleClause =
          state.settings.revealRoleOnDeath && target.role
            ? ` Their papers confirm they were ${target.role === 'MAFIA' ? 'Mafia' : `a ${target.role.charAt(0) + target.role.slice(1).toLowerCase()}`}.`
            : '';
        headline = `The gavel falls on ${target.name} with ${top.count} ${top.count === 1 ? 'vote' : 'votes'}.${roleClause}`;
      }
    } else if (abstainCount >= top.count) {
      headline = `The lounge voted to abstain (${abstainCount} abstained). No one is eliminated today.`;
    } else {
      headline = `The ballot ended in a deadlocked tie at ${top.count} votes. No one is eliminated today.`;
    }
  }

  const voteBreakdown = tallies
    .map((t) => {
      const label =
        t.targetId === 'ABSTAIN'
          ? 'Abstain'
          : state.players.find((p) => p.playerId === t.targetId)?.name || 'Unknown';
      return `${label} (${t.count})`;
    })
    .join(', ');

  state.lastVerdictHeadline = headline;
  state.chronicle.unshift({
    id: makeChronicleId(),
    round: state.round,
    phase: 'VOTE_VERDICT',
    headline,
    secretDetail: eliminated
      ? `Eliminated: ${eliminated.name} (${eliminated.role}). Tallies: ${voteBreakdown || 'None'}.`
      : `Tallies: ${voteBreakdown || 'No votes cast'}.`,
    timestamp: Date.now(),
  });

  const winEffect = checkWinCondition(state);
  if (winEffect) {
    return winEffect;
  }

  const timers = SPEED_PRESETS[state.settings.speedPreset].timers;
  state.phase = 'VOTE_VERDICT';
  state.phaseEndsAt = Date.now() + timers.verdictSec * 1000;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;
  state.lastAnnouncementText = headline;

  return { cue: 'gavel', narration: headline };
}

export function checkWinCondition(state: AuthoritativeRoomState): EngineTransitionEffect | null {
  if (state.phase === 'LOBBY' || state.phase === 'GAME_OVER') return null;

  const alive = state.players.filter((p) => p.alive);
  const aliveMafia = alive.filter((p) => p.role === 'MAFIA').length;
  const aliveTown = alive.length - aliveMafia;

  let winner: Faction | null = null;
  if (aliveMafia === 0) {
    winner = 'TOWN';
  } else if (aliveMafia >= aliveTown) {
    winner = 'MAFIA';
  }

  if (!winner) return null;

  state.winner = winner;
  state.phase = 'GAME_OVER';
  state.phaseEndsAt = null;
  state.isPaused = false;
  state.remainingMsWhenPaused = null;

  const narration =
    winner === 'TOWN'
      ? 'Case closed! The Town has uncovered every Syndicate member. The speakeasy is safe tonight.'
      : 'The Syndicate takes the lounge! The Mafia now outnumbers the Town and claims victory.';
  state.lastAnnouncementText = narration;

  return {
    cue: winner === 'TOWN' ? 'victory_town' : 'victory_mafia',
    narration,
  };
}

export function advancePhaseManually(state: AuthoritativeRoomState): EngineTransitionEffect | null {
  switch (state.phase) {
    case 'ROLE_REVEAL':
      return enterNightPhase(state);
    case 'NIGHT':
      return resolveNightToDawn(state);
    case 'DAWN':
      return enterDayDiscussion(state);
    case 'DAY_DISCUSSION':
      return enterDayVote(state);
    case 'DAY_VOTE':
      return resolveDayVote(state);
    case 'VOTE_VERDICT':
      state.round += 1;
      return enterNightPhase(state);
    default:
      return null;
  }
}

export function tickRoomState(state: AuthoritativeRoomState, now = Date.now()): EngineTransitionEffect | null {
  if (state.isPaused || state.phase === 'LOBBY' || state.phase === 'GAME_OVER') {
    return null;
  }

  // Night early completion after brief anti-tell grace window
  if (state.phase === 'NIGHT' && state.nightActions.allRolesLockedAt && now >= state.nightActions.allRolesLockedAt) {
    return resolveNightToDawn(state);
  }

  if (state.phaseEndsAt && now >= state.phaseEndsAt) {
    return advancePhaseManually(state);
  }

  return null;
}

export function togglePause(state: AuthoritativeRoomState): void {
  if (state.phase === 'LOBBY' || state.phase === 'GAME_OVER') return;
  const now = Date.now();
  if (!state.isPaused) {
    state.isPaused = true;
    state.remainingMsWhenPaused = state.phaseEndsAt ? Math.max(0, state.phaseEndsAt - now) : 0;
    state.phaseEndsAt = null;
  } else {
    state.isPaused = false;
    state.phaseEndsAt = now + (state.remainingMsWhenPaused ?? 0);
    state.remainingMsWhenPaused = null;
  }
}

/**
 * Builds a strict per-recipient filtered snapshot.
 * When `viewerPlayerId` is null (Auto-Moderator Only shared display), NO secret roles or night targets are leaked.
 */
export function buildClientSnapshot(
  state: AuthoritativeRoomState,
  viewerPlayerId: string | null
): ClientStateSnapshot {
  const isGameOver = state.phase === 'GAME_OVER';

  const playersPublic: PlayerPublic[] = state.players.map((p) => {
    const shouldRevealRole = isGameOver || (!p.alive && state.settings.revealRoleOnDeath);
    return {
      playerId: p.playerId,
      name: p.name,
      alive: p.alive,
      connected: p.connected,
      ready: p.ready,
      isHostPlayer: p.isHostPlayer,
      revealedRole: shouldRevealRole ? p.role : null,
      eliminatedRound: p.eliminatedRound,
      eliminatedBy: p.eliminatedBy,
    };
  });

  const viewer = viewerPlayerId
    ? state.players.find((p) => p.playerId === viewerPlayerId) || null
    : null;

  let selfSlice: ClientPrivateSlice | null = null;
  if (viewer) {
    const isMafia = viewer.role === 'MAFIA';
    const mafiaPeers = isMafia
      ? state.players
          .filter((p) => p.role === 'MAFIA')
          .map((p) => ({ playerId: p.playerId, name: p.name, alive: p.alive }))
      : [];

    let myNightTargetId: string | null = null;
    if (viewer.role === 'MAFIA') {
      myNightTargetId = state.nightActions.mafiaVotes[viewer.playerId] || null;
    } else if (viewer.role === 'DOCTOR') {
      myNightTargetId = state.nightActions.doctorSaves[viewer.playerId] || null;
    } else if (viewer.role === 'DETECTIVE') {
      myNightTargetId = state.nightActions.detectiveChecks[viewer.playerId] || null;
    }

    selfSlice = {
      playerId: viewer.playerId,
      name: viewer.name,
      role: viewer.role,
      alive: viewer.alive,
      ready: viewer.ready,
      mafiaPeers,
      mafiaDraftVotes: isMafia && state.phase === 'NIGHT' ? { ...state.nightActions.mafiaVotes } : {},
      detectiveHistory:
        viewer.role === 'DETECTIVE' ? [...(state.detectiveHistory[viewer.playerId] || [])] : [],
      lastProtectedTargetId:
        viewer.role === 'DOCTOR'
          ? state.nightActions.lastProtectedByDoctor[viewer.playerId] || null
          : null,
      myNightTargetId,
      myDayVoteTargetId: state.dayVotes[viewer.playerId] || null,
      myReadyToVote: state.readyToVoteIds.includes(viewer.playerId),
      myDecoyTapped: Boolean(state.nightActions.decoyTaps[viewer.playerId]),
    };
  }

  const voteTallies =
    state.phase === 'DAY_VOTE' || state.phase === 'VOTE_VERDICT' ? computeVoteTallies(state) : [];
  const totalAliveCount = state.players.filter((p) => p.alive).length;
  const totalVotesCast = Object.keys(state.dayVotes).length;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    round: state.round,
    phaseEndsAt: state.phaseEndsAt,
    serverNow: Date.now(),
    isPaused: state.isPaused,
    remainingMsWhenPaused: state.remainingMsWhenPaused,
    winner: state.winner,
    hostMode: state.settings.hostMode,
    maxPlayers: state.settings.maxPlayers,
    roleSummary: getEffectiveRoleSummary(state),
    revealRoleOnDeath: state.settings.revealRoleOnDeath,
    allowConsecutiveProtect: state.settings.allowConsecutiveProtect,
    players: playersPublic,
    voteTallies,
    totalVotesCast,
    totalAliveCount,
    readyToVoteCount: state.readyToVoteIds.length,
    nightProgress: computeNightExpectedAndSubmitted(state),
    lastDawnHeadline: state.lastDawnHeadline,
    lastVerdictHeadline: state.lastVerdictHeadline,
    publicChronicle: state.chronicle.map((c) => ({
      id: c.id,
      round: c.round,
      phase: c.phase,
      headline: c.headline,
      secretDetail: isGameOver ? c.secretDetail : undefined,
      timestamp: c.timestamp,
    })),
    self: selfSlice,
  };
}
