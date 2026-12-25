import Peer, { DataConnection } from 'peerjs';
import {
  AuthoritativeRoomState,
  ClientMessage,
  ClientStateSnapshot,
  HostMessage,
  HostMode,
  RoleCounts,
  SpeedPreset,
} from '../types/game';
import { audioNarrator } from './audioNarrator';
import { SavedHostSession, saveHostSession } from './sessionStorage';
import {
  EngineTransitionEffect,
  advancePhaseManually,
  buildClientSnapshot,
  createInitialRoomState,
  generateRoomCode,
  handleDayVote,
  handleNightAction,
  handleReadyToVote,
  handleRoleReady,
  handleVillagerDecoy,
  markPlayerDisconnected,
  removePlayer,
  resetRoleCountsToAuto,
  returnToLobby,
  roomCodeToPeerId,
  setHostMode,
  startGame,
  tickRoomState,
  togglePause,
  updateHostPlayerName,
  updateRoleCounts,
  updateSpeedPreset,
  upsertPlayer,
} from './gameEngine';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export type HostConnectionStatus = 'initializing' | 'ready' | 'reconnecting' | 'error';

export interface HostControllerCallbacks {
  onStateChange: (snapshot: ClientStateSnapshot, rawState: AuthoritativeRoomState) => void;
  onStatusChange: (status: HostConnectionStatus, errorMessage?: string) => void;
}

export class PeerHostController {
  private peer: Peer | null = null;
  private state: AuthoritativeRoomState;
  private hostPlayerId: string;
  private isRestoredSession: boolean;
  private connections = new Map<string, DataConnection>();
  private connToPlayerId = new Map<DataConnection, string>();
  private lastPingAt = new Map<string, number>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private retryOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: HostControllerCallbacks;
  private initRetries = 0;
  private destroyed = false;

  constructor(callbacks: HostControllerCallbacks, restored?: SavedHostSession | null) {
    this.callbacks = callbacks;
    if (restored) {
      this.isRestoredSession = true;
      this.hostPlayerId = restored.hostPlayerId;
      this.state = {
        ...restored.state,
        // Mark remote players temporarily disconnected until their phones auto-reattach
        players: restored.state.players.map((p) => ({
          ...p,
          connected: p.isHostPlayer ? true : false,
        })),
      };
      // If a match was mid-phase and unpaused, pause gracefully so players have a moment to reconnect
      if (
        this.state.phase !== 'LOBBY' &&
        this.state.phase !== 'GAME_OVER' &&
        !this.state.isPaused &&
        this.state.phaseEndsAt
      ) {
        const remaining = Math.max(5000, this.state.phaseEndsAt - restored.savedAt);
        this.state.isPaused = true;
        this.state.remainingMsWhenPaused = remaining;
        this.state.phaseEndsAt = null;
      }
    } else {
      this.isRestoredSession = false;
      this.hostPlayerId = `host-${Math.random().toString(36).slice(2, 10)}`;
      const code = generateRoomCode(6);
      this.state = createInitialRoomState(code);
    }

    audioNarrator.setPreferences(
      this.state.settings.voiceNarrationEnabled,
      this.state.settings.sfxEnabled
    );
  }

  private handleNetworkWake = (): void => {
    if (this.destroyed || !this.peer) return;
    if (document.visibilityState === 'hidden') return;
    if (this.peer.disconnected && !this.peer.destroyed) {
      try {
        this.peer.reconnect();
      } catch {
        // handled by peer error listener
      }
    }
  };

  public init(): void {
    this.destroyed = false;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleNetworkWake);
      document.addEventListener('visibilitychange', this.handleNetworkWake);
    }
    this.openPeer();
  }

  private openPeer(): void {
    if (this.destroyed) return;
    this.callbacks.onStatusChange(
      'initializing',
      this.isRestoredSession
        ? `Resuming room ${this.state.roomCode} on PeerJS Cloud...`
        : undefined
    );

    if (this.retryOpenTimer) {
      clearTimeout(this.retryOpenTimer);
      this.retryOpenTimer = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore cleanup error
      }
      this.peer = null;
    }

    const peerId = roomCodeToPeerId(this.state.roomCode);
    this.state.peerId = peerId;

    const peer = new Peer(peerId, {
      debug: 0,
      config: ICE_CONFIG,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.initRetries = 0;
      this.callbacks.onStatusChange('ready');
      this.startLoops();
      this.emitState();
    });

    peer.on('connection', (conn) => {
      if (this.destroyed) return;
      this.setupIncomingConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.destroyed) return;
      this.callbacks.onStatusChange('reconnecting', 'Reconnecting to PeerJS signaling server...');
      try {
        peer.reconnect();
      } catch {
        // handled by error event
      }
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'unavailable-id') {
        if (this.isRestoredSession && this.initRetries < 5) {
          // After a quick browser refresh, PeerJS Cloud may hold the old socket for 1-4 seconds.
          // Retry reclaiming the exact same room code so all 25 players auto-reattach!
          this.initRetries += 1;
          this.callbacks.onStatusChange(
            'reconnecting',
            `Reclaiming room ${this.state.roomCode} (attempt ${this.initRetries}/5)...`
          );
          this.retryOpenTimer = setTimeout(() => {
            this.retryOpenTimer = null;
            this.openPeer();
          }, 1800);
          return;
        }
        if (!this.isRestoredSession && this.initRetries < 4) {
          this.initRetries += 1;
          this.state.roomCode = generateRoomCode(6);
          this.openPeer();
          return;
        }
      }
      this.callbacks.onStatusChange(
        'error',
        err.message || 'Unable to connect to the PeerJS cloud signaling server.'
      );
    });
  }

  private setupIncomingConnection(conn: DataConnection): void {
    conn.on('data', (raw) => {
      if (this.destroyed) return;
      const msg = raw as ClientMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
      this.handleClientMessage(conn, msg);
    });

    conn.on('close', () => {
      const playerId = this.connToPlayerId.get(conn);
      if (playerId) {
        this.connToPlayerId.delete(conn);
        if (this.connections.get(playerId) === conn) {
          this.connections.delete(playerId);
          markPlayerDisconnected(this.state, playerId);
          this.emitState();
        }
      }
    });

    conn.on('error', () => {
      const playerId = this.connToPlayerId.get(conn);
      if (playerId && this.connections.get(playerId) === conn) {
        this.connections.delete(playerId);
        this.connToPlayerId.delete(conn);
        markPlayerDisconnected(this.state, playerId);
        this.emitState();
      }
    });
  }

  private sendToConnection(conn: DataConnection, payload: HostMessage): void {
    if (conn.open) {
      try {
        conn.send(payload);
      } catch {
        // ignore transient send failure
      }
    }
  }

  private handleClientMessage(conn: DataConnection, msg: ClientMessage): void {
    if (msg.type === 'JOIN') {
      const result = upsertPlayer(this.state, msg.playerId, msg.name);
      if (!result.accepted) {
        this.sendToConnection(conn, {
          type: 'JOIN_REJECTED',
          reason: result.reason || 'Unable to join room.',
        });
        setTimeout(() => {
          try {
            conn.close();
          } catch {
            // ignore
          }
        }, 250);
        return;
      }

      // Replace any stale connection for this playerId
      const previous = this.connections.get(msg.playerId);
      if (previous && previous !== conn) {
        this.connToPlayerId.delete(previous);
        try {
          previous.close();
        } catch {
          // ignore
        }
      }

      this.connections.set(msg.playerId, conn);
      this.connToPlayerId.set(conn, msg.playerId);
      this.lastPingAt.set(msg.playerId, Date.now());
      this.emitState();
      return;
    }

    const boundPlayerId = this.connToPlayerId.get(conn);
    if (!boundPlayerId || boundPlayerId !== msg.playerId) {
      return;
    }

    this.lastPingAt.set(boundPlayerId, Date.now());

    switch (msg.type) {
      case 'PING':
        this.sendToConnection(conn, { type: 'PONG', sentAt: msg.sentAt });
        break;
      case 'ROLE_READY': {
        const fx = handleRoleReady(this.state, boundPlayerId);
        this.applyEffect(fx);
        this.emitState();
        break;
      }
      case 'NIGHT_ACTION': {
        handleNightAction(this.state, boundPlayerId, msg.targetId);
        this.emitState();
        break;
      }
      case 'VILLAGER_DECOY': {
        handleVillagerDecoy(this.state, boundPlayerId);
        this.emitState();
        break;
      }
      case 'READY_TO_VOTE': {
        const fx = handleReadyToVote(this.state, boundPlayerId, msg.ready);
        this.applyEffect(fx);
        this.emitState();
        break;
      }
      case 'DAY_VOTE': {
        const fx = handleDayVote(this.state, boundPlayerId, msg.targetId);
        this.applyEffect(fx);
        this.emitState();
        break;
      }
    }
  }

  private startLoops(): void {
    this.stopLoops();

    this.tickTimer = setInterval(() => {
      if (this.destroyed) return;
      const fx = tickRoomState(this.state, Date.now());
      if (fx) {
        this.applyEffect(fx);
        this.emitState();
      }
    }, 500);

    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed) return;
      const now = Date.now();
      let changed = false;
      for (const player of this.state.players) {
        if (player.isHostPlayer || !player.connected) continue;
        const lastSeen = this.lastPingAt.get(player.playerId) ?? player.joinedAt;
        if (now - lastSeen > 18000) {
          player.connected = false;
          changed = true;
        }
      }
      if (changed) {
        this.emitState();
      }
    }, 5000);
  }

  private stopLoops(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private applyEffect(fx: EngineTransitionEffect | null): void {
    if (!fx) return;
    if (fx.cue) {
      audioNarrator.playCue(fx.cue);
    }
    if (fx.narration) {
      audioNarrator.speak(fx.narration);
    }
  }

  private emitState(): void {
    // Persist authoritative host state so accidental reload/close can resume seamlessly
    saveHostSession(this.hostPlayerId, this.state);

    // 1. Broadcast filtered private snapshot to each connected remote peer
    for (const [playerId, conn] of this.connections.entries()) {
      const peerSnapshot = buildClientSnapshot(this.state, playerId);
      this.sendToConnection(conn, { type: 'STATE_SYNC', snapshot: peerSnapshot });
    }

    // 2. Build Host's own UI snapshot:
    //    - In Auto-Moderator Only mode -> viewerPlayerId is strictly null (spoiler-safe, cannot play)
    //    - In Host & Play mode -> viewerPlayerId is hostPlayerId
    const viewerId =
      this.state.settings.hostMode === 'host-and-play' ? this.hostPlayerId : null;
    const hostSnapshot = buildClientSnapshot(this.state, viewerId);
    this.callbacks.onStateChange(hostSnapshot, this.state);
  }

  // ---- Host Controls ----

  public setHostMode(mode: HostMode, hostDisplayName: string): void {
    setHostMode(this.state, mode, this.hostPlayerId, hostDisplayName);
    this.emitState();
  }

  public setHostPlayerName(name: string): void {
    updateHostPlayerName(this.state, name);
    this.emitState();
  }

  public setRoleCounts(counts: RoleCounts): void {
    updateRoleCounts(this.state, counts);
    this.emitState();
  }

  public resetAutoRoleScaling(): void {
    resetRoleCountsToAuto(this.state);
    this.emitState();
  }

  public setSpeedPreset(preset: SpeedPreset): void {
    updateSpeedPreset(this.state, preset);
    this.emitState();
  }

  public setRevealRoleOnDeath(enabled: boolean): void {
    this.state.settings.revealRoleOnDeath = enabled;
    this.emitState();
  }

  public setAllowConsecutiveProtect(enabled: boolean): void {
    this.state.settings.allowConsecutiveProtect = enabled;
    this.emitState();
  }

  public setAudioPreferences(voiceEnabled: boolean, sfxEnabled: boolean): void {
    this.state.settings.voiceNarrationEnabled = voiceEnabled;
    this.state.settings.sfxEnabled = sfxEnabled;
    audioNarrator.setPreferences(voiceEnabled, sfxEnabled);
    this.emitState();
  }

  public kickPlayer(playerId: string): void {
    const conn = this.connections.get(playerId);
    if (conn) {
      this.sendToConnection(conn, {
        type: 'KICKED',
        reason: 'You were removed from the table by the host.',
      });
      this.connections.delete(playerId);
      this.connToPlayerId.delete(conn);
      setTimeout(() => {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }, 200);
    }
    const fx = removePlayer(this.state, playerId);
    this.applyEffect(fx);
    this.emitState();
  }

  public startMatch(): string | null {
    audioNarrator.unlock();
    const res = startGame(this.state);
    if ('error' in res) {
      return res.error;
    }
    this.applyEffect(res);
    this.emitState();
    return null;
  }

  public togglePause(): void {
    togglePause(this.state);
    this.emitState();
  }

  public advancePhase(): void {
    audioNarrator.unlock();
    const fx = advancePhaseManually(this.state);
    this.applyEffect(fx);
    this.emitState();
  }

  public playAgain(): void {
    audioNarrator.unlock();
    audioNarrator.stopSpeaking();
    const fx = returnToLobby(this.state);
    this.applyEffect(fx);
    this.emitState();
  }

  public repeatNarration(): void {
    audioNarrator.unlock();
    audioNarrator.repeatLast();
  }

  // ---- Local Player Actions (Strictly disabled in Auto-Moderator Only mode) ----

  public localRoleReady(): void {
    if (this.state.settings.hostMode !== 'host-and-play') return;
    const fx = handleRoleReady(this.state, this.hostPlayerId);
    this.applyEffect(fx);
    this.emitState();
  }

  public localNightAction(targetId: string): void {
    if (this.state.settings.hostMode !== 'host-and-play') return;
    handleNightAction(this.state, this.hostPlayerId, targetId);
    this.emitState();
  }

  public localVillagerDecoy(): void {
    if (this.state.settings.hostMode !== 'host-and-play') return;
    handleVillagerDecoy(this.state, this.hostPlayerId);
    this.emitState();
  }

  public localReadyToVote(ready: boolean): void {
    if (this.state.settings.hostMode !== 'host-and-play') return;
    const fx = handleReadyToVote(this.state, this.hostPlayerId, ready);
    this.applyEffect(fx);
    this.emitState();
  }

  public localDayVote(targetId: string): void {
    if (this.state.settings.hostMode !== 'host-and-play') return;
    const fx = handleDayVote(this.state, this.hostPlayerId, targetId);
    this.applyEffect(fx);
    this.emitState();
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopLoops();
    if (this.retryOpenTimer) {
      clearTimeout(this.retryOpenTimer);
      this.retryOpenTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleNetworkWake);
      document.removeEventListener('visibilitychange', this.handleNetworkWake);
    }
    audioNarrator.stopSpeaking();
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    this.connToPlayerId.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}
