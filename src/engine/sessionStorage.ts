import { AuthoritativeRoomState } from '../types/game';

const PLAYER_SESSION_KEY = 'velvet_alibi_active_player_session';
const HOST_SESSION_KEY = 'velvet_alibi_active_host_session';
const MAX_SESSION_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours

export interface SavedPlayerSession {
  roomCode: string;
  playerName: string;
  savedAt: number;
}

export interface SavedHostSession {
  hostPlayerId: string;
  state: AuthoritativeRoomState;
  savedAt: number;
}

export function savePlayerSession(roomCode: string, playerName: string): void {
  try {
    const payload: SavedPlayerSession = {
      roomCode: roomCode.trim().toUpperCase(),
      playerName: playerName.trim(),
      savedAt: Date.now(),
    };
    localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota or private mode errors
  }
}

export function loadPlayerSession(): SavedPlayerSession | null {
  try {
    const raw = localStorage.getItem(PLAYER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPlayerSession;
    if (
      !parsed ||
      typeof parsed.roomCode !== 'string' ||
      typeof parsed.playerName !== 'string' ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_SESSION_AGE_MS) {
      clearPlayerSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPlayerSession(): void {
  try {
    localStorage.removeItem(PLAYER_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function saveHostSession(hostPlayerId: string, state: AuthoritativeRoomState): void {
  try {
    const payload: SavedHostSession = {
      hostPlayerId,
      state,
      savedAt: Date.now(),
    };
    localStorage.setItem(HOST_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function loadHostSession(): SavedHostSession | null {
  try {
    const raw = localStorage.getItem(HOST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedHostSession;
    if (
      !parsed ||
      typeof parsed.hostPlayerId !== 'string' ||
      !parsed.state ||
      typeof parsed.state.roomCode !== 'string' ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_SESSION_AGE_MS) {
      clearHostSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearHostSession(): void {
  try {
    localStorage.removeItem(HOST_SESSION_KEY);
  } catch {
    // ignore
  }
}
