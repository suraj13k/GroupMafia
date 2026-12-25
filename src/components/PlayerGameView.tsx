import { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  FastForward,
  Gavel,
  LogOut,
  Moon,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ClientStateSnapshot, ROLE_META } from '../types/game';
import { ClientConnectionStatus } from '../engine/peerClient';
import { CountdownClock } from './CountdownClock';
import { RoleEmblem, RolePortraitImage, VelvetAlibiLogo } from './NoirArtwork';
import { QrInviteCard } from './QrInviteCard';

interface HostPlayExtras {
  voiceEnabled: boolean;
  sfxEnabled: boolean;
  onTogglePause: () => void;
  onAdvancePhase: () => void;
  onRepeatNarration: () => void;
  onChangeAudio: (voice: boolean, sfx: boolean) => void;
  onReturnToLobby: () => void;
}

interface PlayerGameViewProps {
  snapshot: ClientStateSnapshot;
  connectionStatus: ClientConnectionStatus;
  connectionMessage?: string | null;
  onReconnectNow?: () => void;
  onRoleReady: () => void;
  onNightAction: (targetId: string) => void;
  onVillagerDecoy: () => void;
  onReadyToVote: (ready: boolean) => void;
  onDayVote: (targetId: string) => void;
  onLeave: () => void;
  hostPlayExtras?: HostPlayExtras;
}

export function PlayerGameView({
  snapshot,
  connectionStatus,
  connectionMessage,
  onReconnectNow,
  onRoleReady,
  onNightAction,
  onVillagerDecoy,
  onReadyToVote,
  onDayVote,
  onLeave,
  hostPlayExtras,
}: PlayerGameViewProps) {
  const [roleRevealed, setRoleRevealed] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    if (snapshot.phase === 'ROLE_REVEAL' || snapshot.phase === 'NIGHT' || snapshot.phase === 'LOBBY') {
      setRoleRevealed(false);
    }
  }, [snapshot.phase, snapshot.round]);

  const self = snapshot.self;
  const role = self?.role ?? null;
  const roleMeta = role ? ROLE_META[role] : null;
  const alivePlayers = snapshot.players.filter((p) => p.alive);
  const isNight = snapshot.phase === 'NIGHT' || snapshot.phase === 'ROLE_REVEAL';

  const latestDetectiveResult =
    self && self.detectiveHistory.length > 0
      ? self.detectiveHistory[self.detectiveHistory.length - 1]
      : null;

  return (
    <div
      className={`min-h-[100dvh] w-full flex flex-col transition-colors duration-500 ${
        isNight ? 'bg-[#08070C]' : 'bg-[#100D11]'
      } text-[#F3ECE0]`}
    >
      {/* Compact Top Mobile HUD */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-[#C9A66B]/20 bg-[#141118]">
        <div className="min-w-0 flex items-center gap-2.5">
          <VelvetAlibiLogo compact />
          <span className="text-xs font-mono text-[#A89E91] hidden sm:inline">
            {snapshot.roomCode}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {role && snapshot.phase !== 'LOBBY' && snapshot.phase !== 'ROLE_REVEAL' && (
            <button
              type="button"
              onClick={() => setRoleRevealed((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9A66B]/35 bg-[#1D1822] text-xs font-medium text-[#F3ECE0] hover:border-[#C9A66B] cursor-pointer whitespace-nowrap"
            >
              {roleRevealed ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-[#C9A66B]" />
                  <span>Hide Role</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#C9A66B]" />
                  <span>Peek Role</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave table"
            className="p-2 rounded-lg border border-white/10 text-[#A89E91] hover:text-white hover:bg-[#241E28] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Optional Compact Host Control Strip when Host & Play is active */}
      {hostPlayExtras && snapshot.phase !== 'LOBBY' && (
        <div className="px-4 sm:px-6 py-2 bg-[#1A151E] border-b border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#C9A66B] font-medium">Host Controls</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={hostPlayExtras.onRepeatNarration}
              className="px-2.5 py-1 rounded border border-white/10 bg-[#120F15] text-[#D6CEC2] hover:text-white cursor-pointer"
            >
              Repeat Cue
            </button>
            <button
              type="button"
              onClick={() =>
                hostPlayExtras.onChangeAudio(
                  !hostPlayExtras.voiceEnabled,
                  hostPlayExtras.sfxEnabled
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#120F15] text-[#D6CEC2] hover:text-white cursor-pointer"
            >
              {hostPlayExtras.voiceEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#8E8479]" />
              )}
              <span>Voice</span>
            </button>
            <button
              type="button"
              onClick={hostPlayExtras.onTogglePause}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#120F15] text-[#D6CEC2] hover:text-white cursor-pointer"
            >
              {snapshot.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{snapshot.isPaused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={hostPlayExtras.onAdvancePhase}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#C9A66B]/40 bg-[#26202C] text-[#F3ECE0] cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 text-[#C9A66B]" />
              <span>Next</span>
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#120F15] text-[#D6CEC2] hover:text-white cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR</span>
            </button>
            <button
              type="button"
              onClick={hostPlayExtras.onReturnToLobby}
              className="px-2.5 py-1 rounded border border-white/10 bg-[#120F15] text-[#F87171] hover:bg-[#2A1417] cursor-pointer"
            >
              Lobby
            </button>
          </div>
        </div>
      )}

      {/* Non-Blocking Connection Recovery Banner */}
      {connectionStatus !== 'connected' && (
        <div className="px-4 py-2.5 bg-[#2A1E12] border-b border-[#D97706]/50 flex items-center justify-between gap-3 text-xs text-[#FDE68A]">
          <span className="flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{connectionMessage || 'Reconnecting to host...'}</span>
          </span>
          {onReconnectNow && (
            <button
              type="button"
              onClick={onReconnectNow}
              className="px-3 py-1 rounded bg-[#C9A66B] text-[#110E14] font-semibold cursor-pointer whitespace-nowrap"
            >
              Reconnect Now
            </button>
          )}
        </div>
      )}

      {/* Main Centered Player Column */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* LOBBY WAITING ROOM */}
        {snapshot.phase === 'LOBBY' && (
          <div className="space-y-5 animate-reveal">
            <div className="rounded-xl border border-[#C9A66B]/30 bg-[#18141C] p-6 text-center">
              <p className="text-xs font-mono text-[#C9A66B] tracking-widest uppercase">
                Room {snapshot.roomCode}
              </p>
              <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#F3ECE0]">
                Welcome, {self?.name || 'Patron'}
              </h1>
              <p className="mt-2 text-sm text-[#BFB5A8]">
                You are seated at the table. Waiting for the host to deal secret dossiers.
              </p>

              <div className="mt-5 pt-4 border-t border-white/8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#A89E91]">
                <span>{snapshot.roleSummary.mafia} Mafia</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.roleSummary.doctor} Doctor</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.roleSummary.detective} Detective</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.roleSummary.villager} Villagers</span>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#161319] p-5">
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="font-display text-base font-bold text-[#F3ECE0]">
                  Seated Patrons
                </h2>
                <span className="font-mono tabular-nums text-xs text-[#C9A66B]">
                  {snapshot.players.length} / {snapshot.maxPlayers}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {snapshot.players.map((p) => (
                  <div
                    key={p.playerId}
                    className={`rounded-lg px-3 py-2 text-sm border ${
                      p.playerId === self?.playerId
                        ? 'border-[#C9A66B]/55 bg-[#231D27] text-[#F3ECE0] font-medium'
                        : 'border-white/6 bg-[#120F15] text-[#D6CEC2]'
                    } truncate`}
                  >
                    {p.name}
                    {p.playerId === self?.playerId ? ' (You)' : ''}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE MATCH HEADER BAR */}
        {snapshot.phase !== 'LOBBY' && self && (
          <>
            <div className="rounded-xl border border-[#C9A66B]/25 bg-[#161319] px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-[#C9A66B]">
                  {isNight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  <span>Round {snapshot.round}</span>
                  <span aria-hidden="true">·</span>
                  <span>{self.alive ? 'Alive' : 'Eliminated'}</span>
                </div>
                <h1 className="mt-1 font-display text-xl font-bold text-[#F3ECE0]">
                  {snapshot.phase === 'ROLE_REVEAL' && 'Inspect Your Dossier'}
                  {snapshot.phase === 'NIGHT' && `Night ${snapshot.round}`}
                  {snapshot.phase === 'DAWN' && `Dawn · Day ${snapshot.round}`}
                  {snapshot.phase === 'DAY_DISCUSSION' && `Day ${snapshot.round} Discussion`}
                  {snapshot.phase === 'DAY_VOTE' && `Day ${snapshot.round} Ballot`}
                  {snapshot.phase === 'VOTE_VERDICT' && 'The Verdict'}
                </h1>
              </div>

              <CountdownClock
                phaseEndsAt={snapshot.phaseEndsAt}
                serverNow={snapshot.serverNow}
                isPaused={snapshot.isPaused}
                remainingMsWhenPaused={snapshot.remainingMsWhenPaused}
                size="md"
              />
            </div>

            {/* PEEKABLE PRIVATE ROLE CARD (Always shown in ROLE_REVEAL, toggleable anytime) */}
            {role && roleMeta && (snapshot.phase === 'ROLE_REVEAL' || roleRevealed) && (
              <div
                className={`rounded-xl border ${roleMeta.borderClass} bg-[#18141C] overflow-hidden animate-reveal`}
              >
                {snapshot.phase === 'ROLE_REVEAL' && !roleRevealed ? (
                  <div className="p-8 text-center">
                    <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#C9A66B]">
                      Confidential Dossier
                    </p>
                    <h2 className="mt-2 font-display text-2xl font-bold text-[#F3ECE0]">
                      Shield Your Screen
                    </h2>
                    <p className="mt-2 text-sm text-[#BFB5A8] max-w-xs mx-auto">
                      Make sure no one is looking over your shoulder before opening your card.
                    </p>
                    <button
                      type="button"
                      onClick={() => setRoleRevealed(true)}
                      className="mt-6 w-full py-3.5 px-5 rounded-lg bg-[#C9A66B] text-[#110E14] font-semibold text-sm hover:bg-[#DDBB80] transition-colors cursor-pointer"
                    >
                      Reveal My Role
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-5">
                    <div className="sm:col-span-2 aspect-[3/4] sm:aspect-auto bg-[#110E14] max-h-[300px] sm:max-h-none overflow-hidden">
                      <RolePortraitImage role={role} />
                    </div>
                    <div className="sm:col-span-3 p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <RoleEmblem role={role} className={`w-5 h-5 ${roleMeta.textClass}`} />
                          <span className={`text-xs font-mono uppercase tracking-wider ${roleMeta.textClass}`}>
                            {roleMeta.shortTitle}
                          </span>
                        </div>
                        <h2 className="mt-1 font-display text-2xl font-bold text-[#F3ECE0]">
                          {roleMeta.name}
                        </h2>
                        <p className="mt-2 text-sm text-[#D6CEC2] leading-relaxed">
                          {roleMeta.objective}
                        </p>

                        {/* Syndicate Partners List (Mafia Only) */}
                        {role === 'MAFIA' && self.mafiaPeers.length > 1 && (
                          <div className="mt-4 pt-3 border-t border-white/10">
                            <p className="text-xs font-semibold text-[#F87171]">
                              Fellow Syndicate Partners
                            </p>
                            <p className="mt-1 text-sm text-[#F3ECE0]">
                              {self.mafiaPeers
                                .filter((m) => m.playerId !== self.playerId)
                                .map((m) => m.name)
                                .join(', ')}
                            </p>
                          </div>
                        )}
                      </div>

                      {snapshot.phase === 'ROLE_REVEAL' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRoleRevealed(false);
                            onRoleReady();
                          }}
                          disabled={self.ready}
                          className={`w-full py-3 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                            self.ready
                              ? 'bg-[#25202A] text-[#34D399]'
                              : 'bg-[#C9A66B] text-[#110E14] hover:bg-[#DDBB80]'
                          }`}
                        >
                          {self.ready ? 'Card Hidden · Ready' : 'Hide Card & Ready'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRoleRevealed(false)}
                          className="w-full py-2.5 px-4 rounded-lg border border-white/15 text-xs font-medium text-[#D6CEC2] hover:bg-[#241E28] cursor-pointer"
                        >
                          Hide Dossier
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ELIMINATED SPECTATOR NOTICE */}
            {!self.alive && snapshot.phase !== 'ROLE_REVEAL' && (
              <div className="rounded-xl border border-white/10 bg-[#151218] p-5 text-center">
                <p className="font-display text-lg font-bold text-[#A89E91]">
                  Watching From the Shadows
                </p>
                <p className="mt-1.5 text-sm text-[#8E8479]">
                  You have been eliminated. Keep silent so you do not tip off the living patrons.
                </p>
              </div>
            )}

            {/* NIGHT PHASE ACTION PANEL */}
            {snapshot.phase === 'NIGHT' && self.alive && role && roleMeta && (
              <section className="rounded-xl border border-[#C9A66B]/25 bg-[#14111B] p-5 space-y-4 animate-reveal">
                <div>
                  <p className={`text-xs font-mono uppercase tracking-wider ${roleMeta.textClass}`}>
                    Night Action · {roleMeta.name}
                  </p>
                  <p className="mt-1.5 text-sm text-[#D6CEC2] leading-relaxed">
                    {roleMeta.nightInstruction}
                  </p>
                </div>

                {role === 'VILLAGER' ? (
                  <div className="pt-2 space-y-3 text-center">
                    <button
                      type="button"
                      onClick={onVillagerDecoy}
                      className={`w-full min-h-[52px] rounded-lg border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                        self.myDecoyTapped
                          ? 'border-[#C9A66B]/60 bg-[#231E29] text-[#DDBB80]'
                          : 'border-white/15 bg-[#1B1722] text-[#F3ECE0] hover:border-[#C9A66B]/50'
                      }`}
                    >
                      {self.myDecoyTapped
                        ? 'Alibi Maintained · Waiting for Dawn'
                        : 'Tap Quietly (Silent Decoy)'}
                    </button>
                    <p className="text-xs text-[#8E8479]">
                      Tapping gives neighbors no clue whether you hold a Night role.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {alivePlayers.map((target) => {
                      const isSelf = target.playerId === self.playerId;
                      const isMafiaPartner =
                        role === 'MAFIA' &&
                        self.mafiaPeers.some((m) => m.playerId === target.playerId);
                      const blockedConsecutiveDoc =
                        role === 'DOCTOR' &&
                        !snapshot.allowConsecutiveProtect &&
                        self.lastProtectedTargetId === target.playerId;
                      const disabled =
                        (role === 'MAFIA' && isMafiaPartner) ||
                        (role === 'DETECTIVE' && isSelf) ||
                        blockedConsecutiveDoc;

                      const selected = self.myNightTargetId === target.playerId;

                      // Show fellow Mafia live target picks so Syndicate coordinates smoothly
                      const mafiaCoVoters =
                        role === 'MAFIA'
                          ? Object.entries(self.mafiaDraftVotes)
                              .filter(([, tId]) => tId === target.playerId)
                              .map(
                                ([mId]) =>
                                  self.mafiaPeers.find((m) => m.playerId === mId)?.name || 'Mafia'
                              )
                          : [];

                      return (
                        <button
                          key={target.playerId}
                          type="button"
                          disabled={disabled}
                          onClick={() => onNightAction(target.playerId)}
                          className={`min-h-[52px] text-left rounded-lg border px-4 py-3 transition-colors flex flex-col justify-center ${
                            disabled
                              ? 'border-white/5 bg-[#0F0D14] text-[#5F5750] cursor-not-allowed'
                              : selected
                              ? role === 'MAFIA'
                                ? 'border-[#DC2626] bg-[#2D1519] text-white cursor-pointer'
                                : role === 'DOCTOR'
                                ? 'border-[#10B981] bg-[#122621] text-white cursor-pointer'
                                : 'border-[#D97706] bg-[#292013] text-white cursor-pointer'
                              : 'border-white/10 bg-[#1B1722] text-[#F3ECE0] hover:border-[#C9A66B]/60 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="text-sm font-medium truncate">
                              {target.name}
                              {isSelf ? ' (You)' : ''}
                            </span>
                            {selected && <Check className="w-4 h-4 shrink-0 text-[#C9A66B]" />}
                          </div>

                          {blockedConsecutiveDoc && (
                            <span className="text-[11px] text-[#8E8479] mt-0.5">
                              Protected last night
                            </span>
                          )}
                          {isMafiaPartner && (
                            <span className="text-[11px] text-[#F87171]/70 mt-0.5">
                              Syndicate partner
                            </span>
                          )}
                          {mafiaCoVoters.length > 0 && (
                            <span className="text-[11px] text-[#FCA5A5] mt-0.5">
                              Targeted by: {mafiaCoVoters.join(', ')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {self.myNightTargetId && (
                  <p className="text-xs text-[#34D399] font-medium">
                    Move locked in. You can still change your choice until Night concludes.
                  </p>
                )}
              </section>
            )}

            {/* DETECTIVE PRIVATE CASE FILE (Visible to Detective only, never leaked) */}
            {role === 'DETECTIVE' && self.detectiveHistory.length > 0 && (
              <section className="rounded-xl border border-[#D97706]/45 bg-[#1F1A14] p-5 space-y-3 animate-reveal">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-[#FBBF24]">
                    Private Case File
                  </h2>
                  <span className="text-[11px] text-[#A89E91]">Only visible to you</span>
                </div>

                {latestDetectiveResult && snapshot.phase === 'DAWN' && (
                  <div className="rounded-lg bg-[#14110D] border border-[#D97706]/40 p-3.5 text-sm">
                    <span className="text-[#BFB5A8]">Night {latestDetectiveResult.round} report: </span>
                    <strong className="text-[#F3ECE0]">{latestDetectiveResult.targetName}</strong>{' '}
                    is{' '}
                    <strong
                      className={
                        latestDetectiveResult.isMafia ? 'text-[#F87171]' : 'text-[#34D399]'
                      }
                    >
                      {latestDetectiveResult.isMafia ? 'MAFIA' : 'INNOCENT'}
                    </strong>
                    .
                  </div>
                )}

                <div className="divide-y divide-white/8 text-xs">
                  {[...self.detectiveHistory].reverse().map((res) => (
                    <div
                      key={`${res.round}-${res.targetId}`}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#D6CEC2]">
                        Night {res.round} · {res.targetName}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          res.isMafia ? 'text-[#F87171]' : 'text-[#34D399]'
                        }`}
                      >
                        {res.isMafia ? 'MAFIA' : 'INNOCENT'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* DAWN & VERDICT HEADLINE CARD */}
            {(snapshot.phase === 'DAWN' || snapshot.phase === 'VOTE_VERDICT') && (
              <section className="rounded-xl border border-[#C9A66B]/35 bg-[#1B161A] p-6 text-center animate-reveal">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#0E0C10] border border-[#C9A66B]/30 mb-3">
                  {snapshot.phase === 'DAWN' ? (
                    <Shield className="w-5 h-5 text-[#C9A66B]" />
                  ) : (
                    <Gavel className="w-5 h-5 text-[#F87171]" />
                  )}
                </div>
                <p className="text-base sm:text-lg text-[#F3ECE0] leading-relaxed">
                  {snapshot.phase === 'DAWN'
                    ? snapshot.lastDawnHeadline
                    : snapshot.lastVerdictHeadline}
                </p>
              </section>
            )}

            {/* DAY DISCUSSION PANEL */}
            {snapshot.phase === 'DAY_DISCUSSION' && (
              <section className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-5 space-y-4 animate-reveal">
                {snapshot.lastDawnHeadline && (
                  <p className="text-sm text-[#D6CEC2] pb-3 border-b border-white/8">
                    {snapshot.lastDawnHeadline}
                  </p>
                )}

                <div>
                  <h2 className="font-display text-base font-bold text-[#F3ECE0]">
                    Open Discussion
                  </h2>
                  <p className="mt-1 text-xs text-[#A89E91]">
                    Debate with the table. Once at least half of alive players tap Ready to Vote, ballots open immediately.
                  </p>
                </div>

                {self.alive && (
                  <button
                    type="button"
                    onClick={() => onReadyToVote(!self.myReadyToVote)}
                    className={`w-full min-h-[48px] rounded-lg px-5 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                      self.myReadyToVote
                        ? 'bg-[#26202C] border border-[#C9A66B] text-[#C9A66B]'
                        : 'bg-[#C9A66B] text-[#110E14] hover:bg-[#DDBB80]'
                    }`}
                  >
                    {self.myReadyToVote
                      ? `Ready to Vote (${snapshot.readyToVoteCount}/${Math.ceil(alivePlayers.length / 2)})`
                      : 'Call for Vote Now'}
                  </button>
                )}
              </section>
            )}

            {/* DAY VOTING BALLOT */}
            {snapshot.phase === 'DAY_VOTE' && (
              <section className="rounded-xl border border-[#B91C1C]/40 bg-[#191318] p-5 space-y-4 animate-reveal">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
                    Cast Your Ballot
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-[#A89E91]">
                    {snapshot.totalVotesCast}/{snapshot.totalAliveCount} voted
                  </span>
                </div>

                {self.alive ? (
                  <div className="space-y-2.5">
                    {alivePlayers.map((target) => {
                      const tally = snapshot.voteTallies.find((t) => t.targetId === target.playerId);
                      const count = tally?.count ?? 0;
                      const selected = self.myDayVoteTargetId === target.playerId;

                      return (
                        <button
                          key={target.playerId}
                          type="button"
                          onClick={() => onDayVote(target.playerId)}
                          className={`w-full min-h-[50px] rounded-lg border px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#DC2626] bg-[#2D1519] text-white'
                              : 'border-white/10 bg-[#120F15] text-[#F3ECE0] hover:border-[#C9A66B]/60'
                          }`}
                        >
                          <span className="text-sm font-medium truncate">
                            {target.name}
                            {target.playerId === self.playerId ? ' (You)' : ''}
                          </span>
                          <span className="font-mono tabular-nums text-xs text-[#C9A66B] shrink-0">
                            {count > 0 ? `${count} ${count === 1 ? 'vote' : 'votes'}` : 'Vote'}
                          </span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => onDayVote('ABSTAIN')}
                      className={`w-full min-h-[48px] rounded-lg border px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        self.myDayVoteTargetId === 'ABSTAIN'
                          ? 'border-[#C9A66B] bg-[#241E28] text-[#F3ECE0]'
                          : 'border-white/10 bg-[#120F15] text-[#A89E91] hover:text-white'
                      }`}
                    >
                      <span className="text-sm font-medium">Abstain / Skip Vote</span>
                      <span className="font-mono tabular-nums text-xs">
                        {snapshot.voteTallies.find((t) => t.targetId === 'ABSTAIN')?.count ?? 0}
                      </span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[#A89E91]">
                    Living patrons are currently casting ballots.
                  </p>
                )}
              </section>
            )}

            {/* COMPACT PUBLIC ROSTER REFERENCE */}
            {snapshot.phase !== 'ROLE_REVEAL' && (
              <section className="rounded-xl border border-white/8 bg-[#141117] p-4">
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-[#D6CEC2]">
                    Table Roster
                  </h3>
                  <span className="font-mono tabular-nums text-[11px] text-[#8E8479]">
                    {alivePlayers.length} / {snapshot.players.length} Alive
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {snapshot.players.map((p) => (
                    <div
                      key={p.playerId}
                      className={`rounded px-2.5 py-1.5 border flex items-center justify-between gap-1.5 ${
                        p.alive
                          ? 'border-white/8 bg-[#1A161F] text-[#F3ECE0]'
                          : 'border-white/5 bg-[#0F0D12] text-[#7A7168] line-through'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {!p.alive && p.revealedRole && (
                        <span className={`text-[10px] shrink-0 ${ROLE_META[p.revealedRole].textClass}`}>
                          {ROLE_META[p.revealedRole].name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* QR Modal for Host & Play */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Room QR Code"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#C9A66B]/40 bg-[#18141C] p-6 relative animate-reveal">
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              aria-label="Close QR dialog"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#A89E91] hover:text-white hover:bg-[#241E28] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="font-display text-lg font-bold text-[#F3ECE0] mb-4">
              Room Invite Code
            </h2>
            <QrInviteCard roomCode={snapshot.roomCode} compact />
          </div>
        </div>
      )}
    </div>
  );
}
