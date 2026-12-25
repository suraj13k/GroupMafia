import Peer, { DataConnection } from 'peerjs';
import { ClientMessage, ClientStateSnapshot, HostMessage } from '../types/game';
import { roomCodeToPeerId } from './gameEngine';
import { PEER_JS_OPTIONS } from './iceConfig';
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
    const stale = this.lastHostActivityAt > 0 && Date.now() - this.lastHostActivityAt > 12000;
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

    const peer = new Peer(PEER_JS_OPTIONS);
    this.peer = peer;

    // Watchdog in case signaling server takes too long to return peer open
    this.clearDialTimers();
    this.dialTimeoutTimer = setTimeout(() => {
      if (!this.destroyed && !this.terminalDisconnect && (!this.conn || !this.conn.open)) {
        this.callbacks.onStatusChange(
          'reconnecting',
          'Connection timed out over network. Retrying P2P tunnel...'
        );
        this.scheduleReconnect();
      }
    }, 10000);

    peer.on('open', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      this.dialHost();
    });

    peer.on('error', (err) => {
      if (this.destroyed || this.terminalDisconnect) return;
      if (err.type === 'peer-unavailable') {
        this.callbacks.onStatusChange(
          this.reconnectAttempts === 0 ? 'error' : 'reconnecting',
          `Room ${this.roomCode} not reachable yet. Confirm the host screen is open—retrying...`
        );
        this.scheduleReconnect();
        return;
      }
      // If DataChannel is already open and healthy, ignore minor signaling hiccups
      if (this.conn && this.conn.open && Date.now() - this.lastHostActivityAt < 12000) {
        return;
      }
      this.callbacks.onStatusChange('reconnecting', 'Connection interrupted. Retrying...');
      this.scheduleReconnect();
    });

    peer.on('disconnected', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      if (!this.conn || !this.conn.open) {
        this.scheduleReconnect();
      }
    });
  }

  private dialHost(): void {
    if (!this.peer || this.destroyed || this.terminalDisconnect) return;

    this.clearDialTimers();
    this.hasReceivedWelcome = false;
    this.callbacks.onStatusChange('connecting', `Opening P2P channel to room ${this.roomCode}...`);

    const hostPeerId = roomCodeToPeerId(this.roomCode);
    const conn = this.peer.connect(hostPeerId, {
      reliable: true,
      serialization: 'json',
    });
    this.conn = conn;

    // Watchdog if ICE negotiation stalls on strict mobile NAT / Wi-Fi
    this.dialTimeoutTimer = setTimeout(() => {
      if (!this.destroyed && !this.terminalDisconnect && (!conn.open || !this.hasReceivedWelcome)) {
        this.callbacks.onStatusChange(
          'reconnecting',
          'P2P handshake took too long. Switching relay & retrying...'
        );
        this.scheduleReconnect();
      }
    }, 9500);

    const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
    if (pc) {
      pc.addEventListener('iceconnectionstatechange', () => {
        if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
        if (pc.iceConnectionState === 'failed') {
          this.stopHeartbeat();
          this.callbacks.onStatusChange('reconnecting', 'Network path dropped. Reconnecting...');
          this.scheduleReconnect();
        }
      });
    }

    conn.on('open', () => {
      if (this.destroyed || this.terminalDisconnect || this.conn !== conn) return;
      this.reconnectAttempts = 0;
      this.lastHostActivityAt = Date.now();
      this.sendJoinHandshake();
      this.startHeartbeat();

      // If initial STATE_SYNC doesn't arrive within 3.5s, re-send JOIN once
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

      // Detect half-open WebRTC channels (common when mobile Safari/Chrome sleeps a tab)
      if (this.lastHostActivityAt > 0 && Date.now() - this.lastHostActivityAt > 13000) {
        this.callbacks.onStatusChange('reconnecting', 'Signal went quiet. Reconnecting...');
        this.reconnectNow();
        return;
      }

      this.send({
        type: 'PING',
        playerId: this.playerId,
        sentAt: Date.now(),
      });
    }, 4000);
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
    const delayMs = Math.min(5500, 1400 + this.reconnectAttempts * 800);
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

  public reconnectNow(): void {
    if (this.destroyed || this.terminalDisconnect) return;
    this.stopTimers();
    this.reconnectAttempts = 0;
    this.callbacks.onStatusChange('reconnecting', 'Reconnecting to host...');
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
