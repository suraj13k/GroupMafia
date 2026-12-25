import Peer, { DataConnection } from 'peerjs';
import { ClientMessage, ClientStateSnapshot, HostMessage } from '../types/game';
import { roomCodeToPeerId } from './gameEngine';
import { buildPeerJsOptions } from './iceConfig';
import {
  acquirePlayerIdForRoom,
  releaseLiveClaim,
  touchLiveClaim,
} from './sessionStorage';

export type ClientConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'rejected'
  | 'kicked'
  | 'room_closed'
  | 'error';

export interface ClientControllerCallbacks {
  onStateSync: (snapshot: ClientStateSnapshot) => void;
  onStatusChange: (status: ClientConnectionStatus, message?: string) => void;
}

export class PeerClientController {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private roomCode: string;
  private playerName: string;
  private playerId: string;
  private callbacks: ClientControllerCallbacks;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private claimTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private dialTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private joinRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHostActivityAt = 0;
  private hasReceivedWelcome = false;
  private reconnectAttempts = 0;
  private forceRelay = false;
  private terminalDisconnect = false;
  private destroyed = false;

  constructor(roomCode: string, playerName: string, callbacks: ClientControllerCallbacks) {
    this.roomCode = roomCode.trim().toUpperCase();
    this.playerName = playerName.trim().slice(0, 22) || 'Patron';
    this.playerId = acquirePlayerIdForRoom(this.roomCode, this.playerName);
    this.callbacks = callbacks;
  }

  private handleNetworkWake = (): void => {
    if (this.destroyed || this.terminalDisconnect) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const stale = this.lastHostActivityAt > 0 && Date.now() - this.lastHostActivityAt > 14000;
    if (!this.conn || !this.conn.open || stale) {
      this.reconnectNow();
    } else {
      this.send({
        type: 'PING',
        playerId: this.playerId,
        sentAt: Date.now(),
      });
    }
  };

  private handlePageHide = (): void => {
    releaseLiveClaim(`pid_${this.playerId}`);
    releaseLiveClaim('player_session');
  };

  public connect(): void {
    this.destroyed = false;
    this.terminalDisconnect = false;

    // Early guard for restricted in-app webviews or non-HTTPS mobile links
    if (typeof window !== 'undefined') {
      if (typeof window.RTCPeerConnection === 'undefined') {
        this.callbacks.onStatusChange(
          'error',
          'WebRTC is disabled in this browser. Open this link directly in Safari or Chrome.'
        );
        return;
      }
      if (!window.isSecureContext && window.location.hostname !== 'localhost') {
        this.callbacks.onStatusChange(
          'error',
          'Mobile browsers require HTTPS for P2P play. Open the https:// link instead.'
        );
        return;
      }
    }

    touchLiveClaim(`pid_${this.playerId}`);
    touchLiveClaim('player_session');

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleNetworkWake);
      window.addEventListener('pagehide', this.handlePageHide);
      document.addEventListener('visibilitychange', this.handleNetworkWake);
    }

    this.claimTimer = setInterval(() => {
      if (!this.destroyed) {
        touchLiveClaim(`pid_${this.playerId}`);
        touchLiveClaim('player_session');
      }
    }, 2000);

    this.callbacks.onStatusChange('connecting', `Dialing room ${this.roomCode}...`);
    this.openPeer();
  }

  private openPeer(): void {
    if (this.destroyed || this.terminalDisconnect) return;

    this.cleanupConnectionOnly();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    const useRelay = this.forceRelay || this.reconnectAttempts % 2 === 1;
    const peer = new Peer(buildPeerJsOptions(useRelay));
    this.peer = peer;

    this.clearDialTimers();
    this.dialTimeoutTimer = setTimeout(() => {
      if (!this.destroyed && !this.terminalDisconnect && (!this.conn || !this.conn.open)) {
        this.callbacks.onStatusChange(
          'reconnecting',
          useRelay
            ? 'Relay server timed out. Retrying direct P2P...'
            : 'Direct P2P timed out. Switching to mobile relay (port 443)...'
        );
        this.scheduleReconnect();
      }
    }, 16000);

    peer.on('open', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      this.dialHost(useRelay);
    });

    peer.on('error', (err) => {
      if (this.destroyed || this.terminalDisconnect) return;
      if (err.type === 'peer-unavailable') {
        this.callbacks.onStatusChange(
          this.reconnectAttempts === 0 ? 'error' : 'reconnecting',
          `Room ${this.roomCode} not found on PeerJS Cloud. Confirm the host screen is open—retrying...`
        );
        this.scheduleReconnect();
        return;
      }
      if (this.conn && this.conn.open && Date.now() - this.lastHostActivityAt < 14000) {
        return;
      }
      this.callbacks.onStatusChange(
        'reconnecting',
        `Network notice (${err.type}). Retrying connection...`
      );
      this.scheduleReconnect();
    });

    peer.on('disconnected', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      if (!this.conn || !this.conn.open) {
        this.scheduleReconnect();
      }
    });
  }

  private dialHost(usingRelay: boolean): void {
    if (!this.peer || this.destroyed || this.terminalDisconnect) return;

    this.clearDialTimers();
    this.hasReceivedWelcome = false;
    this.callbacks.onStatusChange(
      'connecting',
      usingRelay
        ? `Connecting to room ${this.roomCode} via mobile relay...`
        : `Negotiating P2P channel to room ${this.roomCode}...`
    );

    const hostPeerId = roomCodeToPeerId(this.roomCode);
    const conn = this.peer.connect(hostPeerId, {
      reliable: true,
      serialization: 'json',
    });
    this.conn = conn;

    // Give mobile Safari / cellular networks up to 18s to finish STUN/TURN ICE negotiation
    this.dialTimeoutTimer = setTimeout(() => {
      if (!this.destroyed && !this.terminalDisconnect && (!conn.open || !this.hasReceivedWelcome)) {
        this.callbacks.onStatusChange(
          'reconnecting',
          usingRelay
            ? 'Relay handshake timed out. Retrying direct connection...'
            : 'Mobile network blocked direct P2P. Trying relay mode...'
        );
        this.scheduleReconnect();
      }
    }, 18000);

    conn.on('iceStateChanged', (iceState) => {
      if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
      if (iceState === 'checking' && !this.hasReceivedWelcome) {
        this.callbacks.onStatusChange(
          'connecting',
          usingRelay
            ? `Room ${this.roomCode} found · Securing relay tunnel...`
            : `Room ${this.roomCode} found · Securing P2P tunnel...`
        );
      } else if (iceState === 'failed') {
        this.stopHeartbeat();
        this.callbacks.onStatusChange(
          'reconnecting',
          usingRelay
            ? 'Relay tunnel failed. Retrying...'
            : 'Direct P2P blocked by mobile network. Switching to relay...'
        );
        this.scheduleReconnect();
      }
    });

    conn.on('open', () => {
      if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
      this.reconnectAttempts = 0;
      this.lastHostActivityAt = Date.now();
      this.sendJoinHandshake();
      this.startHeartbeat();

      this.joinRetryTimer = setTimeout(() => {
        if (!this.destroyed && this.conn === conn && conn.open && !this.hasReceivedWelcome) {
          this.sendJoinHandshake();
        }
      }, 3500);
    });

    conn.on('data', (raw) => {
      if (this.destroyed || this.conn !== conn) return;
      const msg = raw as HostMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      this.lastHostActivityAt = Date.now();

      if (msg.type === 'STATE_SYNC') {
        this.hasReceivedWelcome = true;
        this.clearDialTimers();
        this.callbacks.onStatusChange('connected');
        this.callbacks.onStateSync(msg.snapshot);
      } else if (msg.type === 'JOIN_REJECTED') {
        this.terminalDisconnect = true;
        this.stopTimers();
        this.callbacks.onStatusChange('rejected', msg.reason);
      } else if (msg.type === 'KICKED') {
        this.terminalDisconnect = true;
        this.stopTimers();
        this.callbacks.onStatusChange('kicked', msg.reason);
      } else if (msg.type === 'ROOM_CLOSED') {
        this.terminalDisconnect = true;
        this.stopTimers();
        this.callbacks.onStatusChange('room_closed', msg.reason);
      }
    });

    conn.on('close', () => {
      if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
      this.stopHeartbeat();
      this.callbacks.onStatusChange('reconnecting', 'Lost signal with host. Reconnecting...');
      this.scheduleReconnect();
    });

    conn.on('error', () => {
      if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
      this.stopHeartbeat();
      this.callbacks.onStatusChange('reconnecting', 'Signal dropped. Reconnecting...');
      this.scheduleReconnect();
    });
  }

  private sendJoinHandshake(): void {
    this.send({
      type: 'JOIN',
      playerId: this.playerId,
      name: this.playerName,
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed || this.terminalDisconnect) return;

      if (!this.conn || !this.conn.open) {
        this.scheduleReconnect();
        return;
      }

      if (this.lastHostActivityAt > 0 && Date.now() - this.lastHostActivityAt > 15000) {
        this.callbacks.onStatusChange('reconnecting', 'Signal went quiet. Reconnecting...');
        this.reconnectNow();
        return;
      }

      this.send({
        type: 'PING',
        playerId: this.playerId,
        sentAt: Date.now(),
      });
    }, 4500);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearDialTimers(): void {
    if (this.dialTimeoutTimer) {
      clearTimeout(this.dialTimeoutTimer);
      this.dialTimeoutTimer = null;
    }
    if (this.joinRetryTimer) {
      clearTimeout(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.terminalDisconnect || this.reconnectTimer) return;
    this.clearDialTimers();
    this.reconnectAttempts += 1;
    const delayMs = Math.min(5500, 1400 + this.reconnectAttempts * 700);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || this.terminalDisconnect) return;
      this.openPeer();
    }, delayMs);
  }

  private stopTimers(): void {
    this.stopHeartbeat();
    this.clearDialTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private cleanupConnectionOnly(): void {
    this.stopHeartbeat();
    this.clearDialTimers();
    if (this.conn) {
      const oldConn = this.conn;
      this.conn = null;
      try {
        oldConn.close();
      } catch {
        // ignore
      }
    }
  }

  private send(msg: ClientMessage): void {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {
        // ignore
      }
    }
  }

  public reconnectNow(forceRelay?: boolean): void {
    if (this.destroyed || this.terminalDisconnect) return;
    if (typeof forceRelay === 'boolean') {
      this.forceRelay = forceRelay;
    }
    this.stopTimers();
    this.reconnectAttempts = 0;
    this.callbacks.onStatusChange(
      'reconnecting',
      this.forceRelay ? 'Connecting via mobile relay (port 443)...' : 'Reconnecting to host...'
    );
    this.openPeer();
  }

  public sendRoleReady(): void {
    this.send({ type: 'ROLE_READY', playerId: this.playerId });
  }

  public sendNightAction(targetId: string): void {
    this.send({ type: 'NIGHT_ACTION', playerId: this.playerId, targetId });
  }

  public sendVillagerDecoy(): void {
    this.send({ type: 'VILLAGER_DECOY', playerId: this.playerId });
  }

  public sendReadyToVote(ready: boolean): void {
    this.send({ type: 'READY_TO_VOTE', playerId: this.playerId, ready });
  }

  public sendDayVote(targetId: string): void {
    this.send({ type: 'DAY_VOTE', playerId: this.playerId, targetId });
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopTimers();
    if (this.claimTimer) {
      clearInterval(this.claimTimer);
      this.claimTimer = null;
    }
    this.cleanupConnectionOnly();
    releaseLiveClaim(`pid_${this.playerId}`);
    releaseLiveClaim('player_session');
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleNetworkWake);
      window.removeEventListener('pagehide', this.handlePageHide);
      document.removeEventListener('visibilitychange', this.handleNetworkWake);
    }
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
