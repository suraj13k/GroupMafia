import { useState } from 'react';
import {
  AlertCircle,
  EyeOff,
  LogOut,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AuthoritativeRoomState,
  ClientStateSnapshot,
  HostMode,
  RoleCounts,
  SPEED_PRESETS,
  SpeedPreset,
} from '../types/game';
import { HostConnectionStatus } from '../engine/peerHost';
import { audioNarrator } from '../engine/audioNarrator';
import { RoleEmblem, VelvetAlibiLogo } from './NoirArtwork';
import { QrInviteCard } from './QrInviteCard';

interface HostLobbyProps {
  snapshot: ClientStateSnapshot;
  rawState: AuthoritativeRoomState;
  connectionStatus: HostConnectionStatus;
  connectionError: string | null;
  hostDisplayName: string;
  onChangeHostDisplayName: (name: string) => void;
  onChangeHostMode: (mode: HostMode) => void;
  onUpdateRoleCounts: (counts: RoleCounts) => void;
  onResetAutoScale: () => void;
  onChangeSpeedPreset: (preset: SpeedPreset) => void;
  onToggleRevealOnDeath: (val: boolean) => void;
  onToggleConsecutiveProtect: (val: boolean) => void;
  onChangeAudio: (voice: boolean, sfx: boolean) => void;
  onKickPlayer: (playerId: string) => void;
  onStartMatch: () => string | null;
  onLeaveRoom: () => void;
}

export function HostLobby({
  snapshot,
  rawState,
  connectionStatus,
  connectionError,
  hostDisplayName,
  onChangeHostDisplayName,
  onChangeHostMode,
  onUpdateRoleCounts,
  onResetAutoScale,
  onChangeSpeedPreset,
  onToggleRevealOnDeath,
  onToggleConsecutiveProtect,
  onChangeAudio,
  onKickPlayer,
  onStartMatch,
  onLeaveRoom,
}: HostLobbyProps) {
  const [startError, setStartError] = useState<string | null>(null);
  const { settings } = rawState;
  const { roleSummary } = snapshot;
  const playerCount = snapshot.players.length;
  const canStart = playerCount >= 4 && connectionStatus === 'ready';

  const handleStart = () => {
    const err = onStartMatch();
    setStartError(err);
  };

  const adjustRole = (key: keyof RoleCounts, delta: number) => {
    onUpdateRoleCounts({
      ...settings.roleCounts,
      [key]: settings.roleCounts[key] + delta,
    });
  };

  const handleTestVoice = () => {
    audioNarrator.unlock();
    audioNarrator.playCue('dawn');
    audioNarrator.speak('Velvet Alibi is ready. Scan the code on screen to take your seat.');
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#0E0C10] text-[#F3ECE0] flex flex-col">
      {/* Compact Game Shell Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-5 sm:px-8 py-4 border-b border-[#C9A66B]/20 bg-[#141117]">
        <div className="flex items-center gap-4">
          <VelvetAlibiLogo compact />
          <span className="hidden sm:inline text-[#C9A66B]/40" aria-hidden="true">
            |
          </span>
          <span className="text-xs text-[#BFB5A8]">
            {settings.hostMode === 'auto-moderator'
              ? 'Auto-Moderator Stage'
              : 'Host & Play Lobby'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Real live PeerJS connection telemetry */}
          <div className="flex items-center gap-2 text-xs text-[#BFB5A8]">
            <span
              className={`w-2 h-2 rounded-full ${
                connectionStatus === 'ready'
                  ? 'bg-[#10B981]'
                  : connectionStatus === 'error'
                  ? 'bg-[#EF4444]'
                  : 'bg-[#D97706]'
              }`}
            />
            <span className="whitespace-nowrap">
              {connectionStatus === 'ready'
                ? 'PeerJS Live'
                : connectionStatus === 'initializing'
                ? 'Opening Room...'
                : connectionStatus === 'reconnecting'
                ? 'Reconnecting...'
                : 'Connection Error'}
            </span>
          </div>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 text-[#BFB5A8] hover:text-[#F3ECE0] hover:bg-[#241E28] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Close Room</span>
          </button>
        </div>
      </header>

      {connectionError && (
        <div className="mx-5 sm:mx-8 mt-4 flex items-center gap-2.5 rounded-lg border border-[#B91C1C]/60 bg-[#2A1417] px-4 py-3 text-sm text-[#FCA5A5]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{connectionError}</span>
        </div>
      )}

      {/* Main 1440px Balanced Lobby Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: QR Stage & Host Mode Control (4 cols) */}
        <section className="lg:col-span-4 space-y-6">
          {/* QR Invite Card */}
          <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
                Scan to Join Table
              </h2>
              <span className="font-mono tabular-nums text-xs text-[#C9A66B]">
                {playerCount} / {settings.maxPlayers}
              </span>
            </div>

            {connectionStatus === 'ready' ? (
              <QrInviteCard roomCode={snapshot.roomCode} />
            ) : (
              <div className="h-[260px] flex flex-col items-center justify-center gap-3 text-sm text-[#A89E91]">
                <RefreshCw className="w-6 h-6 animate-spin text-[#C9A66B]" />
                <span>Connecting to Public PeerJS Cloud...</span>
              </div>
            )}
          </div>

          {/* Host Mode Switcher (Crucial User Requirement) */}
          <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-5">
            <h2 className="font-display text-base font-bold text-[#F3ECE0]">
              Host Participation
            </h2>
            <p className="mt-1 text-xs text-[#A89E91]">
              Decide whether this device runs hands-free as a shared moderator display or enters the game.
            </p>

            <div className="mt-3.5 grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => onChangeHostMode('auto-moderator')}
                className={`text-left rounded-lg p-3.5 border transition-colors cursor-pointer ${
                  settings.hostMode === 'auto-moderator'
                    ? 'bg-[#26202C] border-[#C9A66B] text-[#F3ECE0]'
                    : 'bg-[#120F15] border-white/8 text-[#A89E91] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <EyeOff className="w-4 h-4 text-[#C9A66B] shrink-0" />
                    <span>Auto-Moderator Only</span>
                  </span>
                  <span className="text-[11px] font-mono text-[#C9A66B]">
                    {settings.hostMode === 'auto-moderator' ? 'Active' : 'Select'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#BFB5A8] leading-relaxed">
                  Does not play, receives no role, and cannot vote. Runs a spoiler-safe shared screen with spoken narration.
                </p>
              </button>

              <button
                type="button"
                disabled={
                  settings.hostMode === 'auto-moderator' && playerCount >= settings.maxPlayers
                }
                onClick={() => onChangeHostMode('host-and-play')}
                className={`text-left rounded-lg p-3.5 border transition-colors ${
                  settings.hostMode === 'host-and-play'
                    ? 'bg-[#26202C] border-[#C9A66B] text-[#F3ECE0] cursor-pointer'
                    : playerCount >= settings.maxPlayers
                    ? 'bg-[#120F15] border-white/5 text-[#6F665D] cursor-not-allowed'
                    : 'bg-[#120F15] border-white/8 text-[#A89E91] hover:border-white/20 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <UserCheck className="w-4 h-4 text-[#C9A66B] shrink-0" />
                    <span>Host & Play</span>
                  </span>
                  <span className="text-[11px] font-mono text-[#C9A66B]">
                    {settings.hostMode === 'host-and-play'
                      ? 'Active'
                      : playerCount >= settings.maxPlayers
                      ? 'Table Full'
                      : 'Select'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#BFB5A8] leading-relaxed">
                  {settings.hostMode === 'auto-moderator' && playerCount >= settings.maxPlayers
                    ? 'All 25 seats are taken. Remove a patron first to join as a player.'
                    : 'Joins the roster as a regular player with a private secret role card while still moderating automatically.'}
                </p>
              </button>
            </div>

            {settings.hostMode === 'host-and-play' && (
              <div className="mt-4 pt-4 border-t border-white/8">
                <label
                  htmlFor="host-player-name"
                  className="block text-xs font-medium text-[#BFB5A8] mb-1.5"
                >
                  Your Player Name
                </label>
                <input
                  id="host-player-name"
                  type="text"
                  maxLength={22}
                  value={hostDisplayName}
                  onChange={(e) => onChangeHostDisplayName(e.target.value)}
                  placeholder="Host Name"
                  className="w-full rounded-lg bg-[#0E0C10] border border-[#C9A66B]/30 px-3 py-2 text-sm text-[#F3ECE0] focus:outline-none focus:border-[#C9A66B]"
                />
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Roster Grid + Classic Roles + Audio/Rule Controls (8 cols) */}
        <section className="lg:col-span-8 space-y-6">
          {/* Seated Patrons Roster (up to 25) */}
          <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
                  Seated Patrons
                </h2>
                <p className="text-xs text-[#A89E91] mt-0.5">
                  {playerCount < 4
                    ? `Need ${4 - playerCount} more ${4 - playerCount === 1 ? 'player' : 'players'} to deal roles (minimum 4, maximum 25).`
                    : `${playerCount} seated and ready. Up to ${settings.maxPlayers - playerCount} seats still open.`}
                </p>
              </div>
              <span className="font-mono tabular-nums text-sm text-[#C9A66B]">
                {playerCount} / {settings.maxPlayers}
              </span>
            </div>

            {playerCount === 0 ? (
              <div className="rounded-lg border border-dashed border-[#C9A66B]/25 bg-[#120F15] px-6 py-10 text-center">
                <p className="font-display text-base text-[#F3ECE0]">
                  The Lounge Is Quiet
                </p>
                <p className="mt-1.5 text-xs text-[#A89E91] max-w-sm mx-auto">
                  Have players point their phone cameras at the QR code on the left or type room code{' '}
                  <span className="font-mono text-[#C9A66B]">{snapshot.roomCode}</span>.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5">
                {snapshot.players.map((p, idx) => (
                  <div
                    key={p.playerId}
                    className="group flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#120F15] px-3 py-2.5"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          p.connected ? 'bg-[#10B981]' : 'bg-[#D97706]'
                        }`}
                        title={p.connected ? 'Connected' : 'Reconnecting'}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F3ECE0] truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#8E8479]">
                          Seat {idx + 1}
                          {p.isHostPlayer ? ' · Host' : ''}
                        </p>
                      </div>
                    </div>

                    {!p.isHostPlayer && (
                      <button
                        type="button"
                        onClick={() => onKickPlayer(p.playerId)}
                        title={`Remove ${p.name}`}
                        aria-label={`Remove ${p.name}`}
                        className="p-1.5 rounded text-[#8E8479] hover:text-[#F87171] hover:bg-[#2A1417] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Classic Role Balance & Match Settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Classic 4-Role Deck */}
            <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#F3ECE0]">
                    Classic Role Deck
                  </h2>
                  <p className="text-xs text-[#A89E91]">
                    {settings.autoScaleRoles
                      ? 'Auto-balanced for room size'
                      : 'Custom counts active'}
                  </p>
                </div>
                {!settings.autoScaleRoles && (
                  <button
                    type="button"
                    onClick={onResetAutoScale}
                    className="inline-flex items-center gap-1 text-xs text-[#C9A66B] hover:text-[#DDBB80] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Auto-Balance</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-white/8">
                {(
                  [
                    { key: 'mafia', label: 'Mafia', role: 'MAFIA', count: roleSummary.mafia, color: 'text-[#F87171]' },
                    { key: 'doctor', label: 'Doctor', role: 'DOCTOR', count: roleSummary.doctor, color: 'text-[#34D399]' },
                    { key: 'detective', label: 'Detective', role: 'DETECTIVE', count: roleSummary.detective, color: 'text-[#FBBF24]' },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <RoleEmblem role={item.role} className={`w-4 h-4 ${item.color}`} />
                      <span className="text-sm font-medium text-[#F3ECE0]">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adjustRole(item.key, -1)}
                        aria-label={`Decrease ${item.label}`}
                        className="w-8 h-8 rounded-md border border-white/10 bg-[#120F15] flex items-center justify-center text-[#D6CEC2] hover:border-[#C9A66B]/60 hover:text-white cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono tabular-nums text-sm font-semibold text-[#F3ECE0]">
                        {item.count}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustRole(item.key, 1)}
                        aria-label={`Increase ${item.label}`}
                        className="w-8 h-8 rounded-md border border-white/10 bg-[#120F15] flex items-center justify-center text-[#D6CEC2] hover:border-[#C9A66B]/60 hover:text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="pt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <RoleEmblem role="VILLAGER" className="w-4 h-4 text-[#DDBB80]" />
                    <div>
                      <span className="text-sm font-medium text-[#F3ECE0]">Villagers</span>
                      <span className="block text-[11px] text-[#8E8479]">Fills remaining seats</span>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold text-[#C9A66B] pr-10">
                    {roleSummary.villager}
                  </span>
                </div>
              </div>
            </div>

            {/* Pacing, Rules & Spoken Narration */}
            <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#F3ECE0]">
                    Pacing & Audio Cues
                  </h2>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0E0C10] border border-white/5">
                    {(['fast', 'standard', 'extended'] as SpeedPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onChangeSpeedPreset(preset)}
                        className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          settings.speedPreset === preset
                            ? 'bg-[#26202C] text-[#F3ECE0] ring-1 ring-[#C9A66B]/45'
                            : 'text-[#A89E91] hover:text-[#F3ECE0]'
                        }`}
                      >
                        {SPEED_PRESETS[preset].label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] font-mono text-[#8E8479]">
                    {SPEED_PRESETS[settings.speedPreset].summary}
                  </p>
                </div>

                <div className="space-y-2.5 border-t border-white/8 pt-3.5 text-sm">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[#D6CEC2] text-xs">Reveal role on elimination</span>
                    <input
                      type="checkbox"
                      checked={settings.revealRoleOnDeath}
                      onChange={(e) => onToggleRevealOnDeath(e.target.checked)}
                      className="w-4 h-4 accent-[#C9A66B] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[#D6CEC2] text-xs">Doctor can protect same player twice in a row</span>
                    <input
                      type="checkbox"
                      checked={settings.allowConsecutiveProtect}
                      onChange={(e) => onToggleConsecutiveProtect(e.target.checked)}
                      className="w-4 h-4 accent-[#C9A66B] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[#D6CEC2] text-xs">Spoken room narration (Web Speech)</span>
                    <input
                      type="checkbox"
                      checked={settings.voiceNarrationEnabled}
                      onChange={(e) => onChangeAudio(e.target.checked, settings.sfxEnabled)}
                      className="w-4 h-4 accent-[#C9A66B] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[#D6CEC2] text-xs">Speakeasy sound chimes</span>
                    <input
                      type="checkbox"
                      checked={settings.sfxEnabled}
                      onChange={(e) => onChangeAudio(settings.voiceNarrationEnabled, e.target.checked)}
                      className="w-4 h-4 accent-[#C9A66B] cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestVoice}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[#C9A66B]/30 bg-[#120F15] text-xs font-medium text-[#D6CEC2] hover:border-[#C9A66B]/60 hover:text-[#F3ECE0] transition-colors cursor-pointer"
              >
                {settings.voiceNarrationEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#C9A66B]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#8E8479]" />
                )}
                <span>Test Room Audio & Voice</span>
              </button>
            </div>
          </div>

          {/* Start Match Footer Action */}
          <div className="rounded-xl border border-[#C9A66B]/30 bg-[#18141C] p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F3ECE0]">
                {settings.hostMode === 'auto-moderator'
                  ? 'Ready to launch Auto-Moderator Stage'
                  : 'Ready to deal cards (Host Playing)'}
              </p>
              <p className="text-xs text-[#A89E91] mt-0.5">
                {startError ||
                  (canStart
                    ? `${roleSummary.mafia} Mafia · ${roleSummary.doctor} Doctor · ${roleSummary.detective} Detective · ${roleSummary.villager} Villagers`
                    : 'Waiting for at least 4 players to join via QR code or room code.')}
              </p>
            </div>

            <button
              type="button"
              disabled={!canStart}
              onClick={handleStart}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-lg text-sm font-semibold tracking-wide transition-all whitespace-nowrap shrink-0 ${
                canStart
                  ? 'bg-[#C9A66B] text-[#110E14] hover:bg-[#DDBB80] active:scale-[0.99] cursor-pointer'
                  : 'bg-[#26212C] text-[#7A7168] cursor-not-allowed'
              }`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Deal Roles & Start</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
