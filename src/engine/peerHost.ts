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
import { buildPeerJsOptions } from './iceConfig';
import {
  SavedHostSession,
  releaseLiveClaim,
  saveHostSession,
  touchLiveClaim,
} from './sessionStorage';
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
  private claimTimer: ReturnType<typeof setInterval> | null = null;
  private retryOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: HostControllerCallbacks;
  private initRetries = 0;
  private isClosing = false;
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
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.peer.disconnected && !this.peer.destroyed) {
      try {
        this.peer.reconnect();
      } catch {
        // handled by peer error listener
      }
    }
  };

  private handlePageHide = (): void => {
    releaseLiveClaim('host_session');
  };

  public init(): void {
    this.destroyed = false;
    touchLiveClaim('host_session');
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleNetworkWake);
      window.addEventListener('pagehide', this.handlePageHide);
      document.addEventListener('visibilitychange', this.handleNetworkWake);
    }
    this.claimTimer = setInterval(() => {
      if (!this.destroyed) {
        touchLiveClaim('host_session');
      }
    }, 2000);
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

    const peer = new Peer(peerId, buildPeerJsOptions(false));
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
        if (!peer.destroyed) {
          peer.reconnect();
        }
      } catch {
        // handled by error event
      }
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'unavailable-id') {
        if (this.isRestoredSession && this.initRetries < 6) {
          this.initRetries += 1;
          this.callbacks.onStatusChange(
            'reconnecting',
            `Reclaiming room ${this.state.roomCode} (attempt ${this.initRetries}/6)...`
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
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        this.callbacks.onStatusChange('reconnecting', 'Signaling hiccup — reconnecting...');
        if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
          setTimeout(() => {
            if (!this.destroyed && this.peer && !this.peer.destroyed && this.peer.disconnected) {
              try {
                this.peer.reconnect();
              } catch {
                // ignore
              }
            }
          }, 2000);
        }
        return;
      }
      this.callbacks.onStatusChange(
        'error',
        err.message || 'Unable to connect to the PeerJS cloud signaling server.'
      );
    });
  }

  private detachConnection(conn: DataConnection): void {
    if (this.destroyed || this.isClosing) return;
    const playerId = this.connToPlayerId.get(conn);
    if (!playerId) return;
    this.connToPlayerId.delete(conn);
    if (this.connections.get(playerId) === conn) {
      this.connections.delete(playerId);
      markPlayerDisconnected(this.state, playerId);
      this.emitState();
    }
  }

  private setupIncomingConnection(conn: DataConnection): void {
    conn.on('data', (raw) => {
      if (this.destroyed) return;
      const msg = raw as ClientMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
      this.handleClientMessage(conn, msg);
    });

    conn.on('close', () => {
      this.detachConnection(conn);
    });

    conn.on('error', () => {
      this.detachConnection(conn);
    });

    conn.on('iceStateChanged', (iceState) => {
      if (iceState === 'failed' || iceState === 'closed') {
        this.detachConnection(conn);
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
    } else {
      conn.once('open', () => {
        if (!this.destroyed && conn.open) {
          try {
            conn.send(payload);
          } catch {
            // ignore
          }
        }
      });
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

    // If a player briefly timed out and started sending packets again, restore connected status
    const record = this.state.players.find((p) => p.playerId === boundPlayerId);
    if (record && !record.connected) {
      record.connected = true;
      this.emitState();
    }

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

      // Ensure Host stays connected to PeerJS Cloud signaling server so new/reconnecting players can reach it
      if (this.peer && this.peer.disconnected && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }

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
    if (this.destroyed || this.isClosing) return;
    saveHostSession(this.hostPlayerId, this.state);

    for (const [playerId, conn] of this.connections.entries()) {
      const peerSnapshot = buildClientSnapshot(this.state, playerId);
      this.sendToConnection(conn, { type: 'STATE_SYNC', snapshot: peerSnapshot });
    }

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

  /**
   * Explicitly closes the room, notifies all connected players immediately so they
   * exit instead of trying to reconnect, and tears down PeerJS cleanly after flush.
   */
  public closeRoom(reason = 'The host closed the room.'): void {
    if (this.isClosing || this.destroyed) return;
    this.isClosing = true;
    this.stopLoops();
    if (this.claimTimer) {
      clearInterval(this.claimTimer);
      this.claimTimer = null;
    }
    releaseLiveClaim('host_session');

    for (const conn of this.connections.values()) {
      if (conn.open) {
        try {
          conn.send({ type: 'ROOM_CLOSED', reason } satisfies HostMessage);
        } catch {
          // ignore
        }
      }
    }

    setTimeout(() => {
      this.destroy();
    }, 200);
  }

  public destroy(): void {
    this.isClosing = true;
    this.destroyed = true;
    this.stopLoops();
    if (this.claimTimer) {
      clearInterval(this.claimTimer);
      this.claimTimer = null;
    }
    if (this.retryOpenTimer) {
      clearTimeout(this.retryOpenTimer);
      this.retryOpenTimer = null;
    }
    releaseLiveClaim('host_session');
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleNetworkWake);
      window.removeEventListener('pagehide', this.handlePageHide);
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
