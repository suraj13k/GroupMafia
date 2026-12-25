import { AuthoritativeRoomState } from '../types/game';

const PLAYER_SESSION_KEY = 'velvet_alibi_active_player_session';
const HOST_SESSION_KEY = 'velvet_alibi_active_host_session';
const TAB_PLAYER_SESSION_KEY = 'velvet_alibi_tab_player_session';
const TAB_HOST_SESSION_KEY = 'velvet_alibi_tab_host_session';
const LIVE_CLAIM_PREFIX = 'velvet_alibi_live_claim_';
const MAX_SESSION_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours
const LIVE_CLAIM_TTL_MS = 5500;

// Unique identifier per browser tab (persists across same-tab reloads via sessionStorage)
function getTabId(): string {
  if (typeof window === 'undefined') return 'ssr-tab';
  try {
    const existing = sessionStorage.getItem('velvet_alibi_tab_id');
    if (existing) return existing;
    const created = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('velvet_alibi_tab_id', created);
    return created;
  } catch {
    return `tab-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export const CURRENT_TAB_ID = getTabId();

interface LiveClaim {
  tabId: string;
  ts: number;
}

export function isClaimedByAnotherLiveTab(claimKey: string): boolean {
  try {
    const raw = localStorage.getItem(`${LIVE_CLAIM_PREFIX}${claimKey}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as LiveClaim;
    if (!parsed || parsed.tabId === CURRENT_TAB_ID) return false;
    return Date.now() - parsed.ts < LIVE_CLAIM_TTL_MS;
  } catch {
    return false;
  }
}

export function touchLiveClaim(claimKey: string): void {
  try {
    const payload: LiveClaim = { tabId: CURRENT_TAB_ID, ts: Date.now() };
    localStorage.setItem(`${LIVE_CLAIM_PREFIX}${claimKey}`, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function releaseLiveClaim(claimKey: string): void {
  try {
    const raw = localStorage.getItem(`${LIVE_CLAIM_PREFIX}${claimKey}`);
    if (!raw) return;
    const parsed = JSON.parse(raw) as LiveClaim;
    if (parsed && parsed.tabId === CURRENT_TAB_ID) {
      localStorage.removeItem(`${LIVE_CLAIM_PREFIX}${claimKey}`);
    }
  } catch {
    // ignore
  }
}

/**
 * Resolves a playerId for a given room code without colliding across multiple tabs in the same browser/phone:
 * 1. If this tab already has a playerId in sessionStorage (same-tab refresh), always reuse it.
 * 2. Else if localStorage has a playerId for this room that is NOT currently held by another live open tab,
 *    reuse it so accidentally closing a tab and reopening restores the exact seat & role!
 * 3. Else (another open tab in this browser is actively playing that seat), create a fresh independent playerId.
 */
export function acquirePlayerIdForRoom(roomCode: string, playerName: string): string {
  const normalizedRoom = roomCode.trim().toUpperCase();
  const normalizedName = playerName.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'patron';
  const tabKey = `velvet_alibi_tab_pid_${normalizedRoom}_${normalizedName}`;
  const localKey = `velvet_alibi_pid_${normalizedRoom}_${normalizedName}`;

  try {
    const tabExisting = sessionStorage.getItem(tabKey);
    if (tabExisting) {
      touchLiveClaim(`pid_${tabExisting}`);
      return tabExisting;
    }

    const localExisting = localStorage.getItem(localKey);
    if (localExisting && !isClaimedByAnotherLiveTab(`pid_${localExisting}`)) {
      sessionStorage.setItem(tabKey, localExisting);
      touchLiveClaim(`pid_${localExisting}`);
      return localExisting;
    }

    const created = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(tabKey, created);
    if (!localExisting || !isClaimedByAnotherLiveTab(`pid_${localExisting}`)) {
      localStorage.setItem(localKey, created);
    }
    touchLiveClaim(`pid_${created}`);
    return created;
  } catch {
    return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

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
  const payload: SavedPlayerSession = {
    roomCode: roomCode.trim().toUpperCase(),
    playerName: playerName.trim(),
    savedAt: Date.now(),
  };
  try {
    sessionStorage.setItem(TAB_PLAYER_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
  try {
    // Only store in shared localStorage if another tab isn't actively holding a different player session
    if (!isClaimedByAnotherLiveTab('player_session')) {
      localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(payload));
    }
    touchLiveClaim('player_session');
  } catch {
    // ignore
  }
}

export function loadPlayerSession(): SavedPlayerSession | null {
  // 1. Check same-tab sessionStorage first (handles F5 / reload cleanly even with multiple tabs open)
  try {
    const tabRaw = sessionStorage.getItem(TAB_PLAYER_SESSION_KEY);
    if (tabRaw) {
      const parsed = JSON.parse(tabRaw) as SavedPlayerSession;
      if (parsed && parsed.roomCode && Date.now() - parsed.savedAt <= MAX_SESSION_AGE_MS) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  // 2. Check localStorage ONLY if no other open tab currently owns the active player session
  if (isClaimedByAnotherLiveTab('player_session')) {
    return null;
  }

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

export function clearPlayerSession(force = false): void {
  try {
    sessionStorage.removeItem(TAB_PLAYER_SESSION_KEY);
  } catch {
    // ignore
  }
  try {
    if (force || !isClaimedByAnotherLiveTab('player_session')) {
      localStorage.removeItem(PLAYER_SESSION_KEY);
    }
    releaseLiveClaim('player_session');
  } catch {
    // ignore
  }
}

export function saveHostSession(hostPlayerId: string, state: AuthoritativeRoomState): void {
  const payload: SavedHostSession = {
    hostPlayerId,
    state,
    savedAt: Date.now(),
  };
  try {
    sessionStorage.setItem(TAB_HOST_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(HOST_SESSION_KEY, JSON.stringify(payload));
    touchLiveClaim('host_session');
  } catch {
    // ignore
  }
}

export function loadHostSession(): SavedHostSession | null {
  // 1. Same-tab reload
  try {
    const tabRaw = sessionStorage.getItem(TAB_HOST_SESSION_KEY);
    if (tabRaw) {
      const parsed = JSON.parse(tabRaw) as SavedHostSession;
      if (parsed && parsed.state?.roomCode && Date.now() - parsed.savedAt <= MAX_SESSION_AGE_MS) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  // 2. Closed-tab recovery: DO NOT steal an active Host session if another open tab is already hosting!
  if (isClaimedByAnotherLiveTab('host_session')) {
    return null;
  }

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
      clearHostSession(true);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearHostSession(force = false): void {
  try {
    sessionStorage.removeItem(TAB_HOST_SESSION_KEY);
  } catch {
    // ignore
  }
  try {
    if (force || !isClaimedByAnotherLiveTab('host_session')) {
      localStorage.removeItem(HOST_SESSION_KEY);
    }
    releaseLiveClaim('host_session');
  } catch {
    // ignore
  }
}
