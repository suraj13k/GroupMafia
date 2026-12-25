import Peer, { DataConnection } from 'peerjs';
import { ClientMessage, ClientStateSnapshot, HostMessage } from '../types/game';
import { roomCodeToPeerId } from './gameEngine';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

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

function getOrCreatePlayerId(roomCode: string): string {
  const key = `velvet_alibi_pid_${roomCode.toUpperCase()}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export class PeerClientController {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private roomCode: string;
  private playerName: string;
  private playerId: string;
  private callbacks: ClientControllerCallbacks;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private terminalDisconnect = false;
  private destroyed = false;

  constructor(roomCode: string, playerName: string, callbacks: ClientControllerCallbacks) {
    this.roomCode = roomCode.trim().toUpperCase();
    this.playerName = playerName.trim().slice(0, 22) || 'Patron';
    this.playerId = getOrCreatePlayerId(this.roomCode);
    this.callbacks = callbacks;
  }

  private handleNetworkWake = (): void => {
    if (this.destroyed || this.terminalDisconnect) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.conn || !this.conn.open) {
      this.reconnectNow();
    } else {
      // Immediately send a fresh ping so host marks us connected right away
      this.send({
        type: 'PING',
        playerId: this.playerId,
        sentAt: Date.now(),
      });
    }
  };

  public connect(): void {
    this.destroyed = false;
    this.terminalDisconnect = false;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleNetworkWake);
      document.addEventListener('visibilitychange', this.handleNetworkWake);
    }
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

    const peer = new Peer({
      debug: 0,
      config: ICE_CONFIG,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      this.dialHost();
    });

    peer.on('error', (err) => {
      if (this.destroyed || this.terminalDisconnect) return;
      if (err.type === 'peer-unavailable') {
        if (this.reconnectAttempts === 0) {
          this.callbacks.onStatusChange(
            'error',
            `Room ${this.roomCode} was not found. Check the code or ask the host to confirm the room is open.`
          );
          this.scheduleReconnect();
          return;
        }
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

    const hostPeerId = roomCodeToPeerId(this.roomCode);
    const conn = this.peer.connect(hostPeerId, {
      reliable: true,
      serialization: 'json',
    });
    this.conn = conn;

    conn.on('open', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      this.reconnectAttempts = 0;
      this.send({
        type: 'JOIN',
        playerId: this.playerId,
        name: this.playerName,
      });
      this.startHeartbeat();
    });

    conn.on('data', (raw) => {
      if (this.destroyed) return;
      const msg = raw as HostMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      if (msg.type === 'STATE_SYNC') {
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
      if (this.destroyed || this.terminalDisconnect) return;
      this.stopHeartbeat();
      this.callbacks.onStatusChange('reconnecting', 'Lost signal with host. Reconnecting...');
      this.scheduleReconnect();
    });

    conn.on('error', () => {
      if (this.destroyed || this.terminalDisconnect) return;
      this.stopHeartbeat();
      this.callbacks.onStatusChange('reconnecting', 'Signal dropped. Reconnecting...');
      this.scheduleReconnect();
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed || !this.conn || !this.conn.open) return;
      this.send({
        type: 'PING',
        playerId: this.playerId,
        sentAt: Date.now(),
      });
    }, 5000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.terminalDisconnect || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(6000, 1800 + this.reconnectAttempts * 900);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || this.terminalDisconnect) return;
      this.openPeer();
    }, delayMs);
  }

  private stopTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private cleanupConnectionOnly(): void {
    this.stopHeartbeat();
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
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
    this.cleanupConnectionOnly();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleNetworkWake);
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
