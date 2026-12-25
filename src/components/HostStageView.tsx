import { useState } from 'react';
import {
  FastForward,
  Moon,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Gavel,
  EyeOff,
} from 'lucide-react';
import { AuthoritativeRoomState, ClientStateSnapshot, ROLE_META } from '../types/game';
import { CountdownClock } from './CountdownClock';
import { RoleEmblem, VelvetAlibiLogo } from './NoirArtwork';
import { QrInviteCard } from './QrInviteCard';

interface HostStageViewProps {
  snapshot: ClientStateSnapshot;
  rawState: AuthoritativeRoomState;
  onTogglePause: () => void;
  onAdvancePhase: () => void;
  onRepeatNarration: () => void;
  onChangeAudio: (voice: boolean, sfx: boolean) => void;
  onKickPlayer: (playerId: string) => void;
  onReturnToLobby: () => void;
}

function getPhaseDisplay(snapshot: ClientStateSnapshot): {
  title: string;
  subtitle: string;
  atmosphere: 'night' | 'dawn' | 'day' | 'vote';
} {
  switch (snapshot.phase) {
    case 'ROLE_REVEAL':
      return {
        title: 'Secret Dossiers Dealt',
        subtitle: 'Players: glance privately at your phone and tap Ready when your card is hidden.',
        atmosphere: 'night',
      };
    case 'NIGHT':
      return {
        title: `Night ${snapshot.round}`,
        subtitle: 'Everyone keep your eyes lowered. Mafia, Doctor, and Detective are submitting moves silently.',
        atmosphere: 'night',
      };
    case 'DAWN':
      return {
        title: `Dawn · Day ${snapshot.round}`,
        subtitle: snapshot.lastDawnHeadline || 'Morning breaks over the speakeasy.',
        atmosphere: 'dawn',
      };
    case 'DAY_DISCUSSION':
      return {
        title: `Day ${snapshot.round} Discussion`,
        subtitle: 'Compare alibis aloud. Tap Ready to Vote on your phone once the table is ready for a ballot.',
        atmosphere: 'day',
      };
    case 'DAY_VOTE':
      return {
        title: `Day ${snapshot.round} Ballot`,
        subtitle: 'Cast your vote on your phone to eliminate a suspect or abstain.',
        atmosphere: 'vote',
      };
    case 'VOTE_VERDICT':
      return {
        title: 'The Verdict',
        subtitle: snapshot.lastVerdictHeadline || 'The ballots have been counted.',
        atmosphere: 'vote',
      };
    default:
      return {
        title: 'Velvet Alibi',
        subtitle: '',
        atmosphere: 'day',
      };
  }
}

export function HostStageView({
  snapshot,
  rawState,
  onTogglePause,
  onAdvancePhase,
  onRepeatNarration,
  onChangeAudio,
  onKickPlayer,
  onReturnToLobby,
}: HostStageViewProps) {
  const [showQrModal, setShowQrModal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const phaseInfo = getPhaseDisplay(snapshot);
  const { voiceNarrationEnabled, sfxEnabled } = rawState.settings;

  const isNightBg = phaseInfo.atmosphere === 'night';
  const alivePlayers = snapshot.players.filter((p) => p.alive);
  const readyRevealCount = snapshot.players.filter((p) => p.ready).length;

  return (
    <div
      className={`min-h-[100dvh] w-full flex flex-col transition-colors duration-500 ${
        isNightBg ? 'bg-[#08070C]' : 'bg-[#120F12]'
      } text-[#F3ECE0]`}
    >
      {/* Top Auto-Moderator Stage Control Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-8 py-3.5 border-b border-[#C9A66B]/20 bg-[#120F16]/90">
        <div className="flex items-center gap-3.5">
          <VelvetAlibiLogo compact />
          <span className="hidden md:inline text-[#C9A66B]/35" aria-hidden="true">
            |
          </span>
          <div className="hidden md:flex items-center gap-2 text-xs text-[#BFB5A8]">
            <EyeOff className="w-3.5 h-3.5 text-[#C9A66B]" />
            <span>Auto-Moderator Display (Spoiler-Safe)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#F3ECE0]">{snapshot.roomCode}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRepeatNarration}
            title="Repeat last spoken cue"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1A161F] text-[#D6CEC2] hover:border-[#C9A66B]/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#C9A66B]" />
            <span>Repeat Cue</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeAudio(!voiceNarrationEnabled, !voiceNarrationEnabled ? true : sfxEnabled)}
            title={voiceNarrationEnabled ? 'Mute voice narration' : 'Enable voice narration'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1A161F] text-[#D6CEC2] hover:border-[#C9A66B]/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {voiceNarrationEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-[#34D399]" />
                <span>Voice On</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-[#8E8479]" />
                <span>Voice Muted</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1A161F] text-[#D6CEC2] hover:border-[#C9A66B]/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {snapshot.isPaused ? (
              <>
                <Play className="w-3.5 h-3.5 text-[#C9A66B]" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-[#C9A66B]" />
                <span>Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onAdvancePhase}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C9A66B]/40 bg-[#231D27] text-[#F3ECE0] hover:bg-[#2F2735] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FastForward className="w-3.5 h-3.5 text-[#C9A66B]" />
            <span>Next Phase</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1A161F] text-[#D6CEC2] hover:border-[#C9A66B]/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5 text-[#C9A66B]" />
            <span>QR</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1A161F] text-[#A89E91] hover:text-[#F87171] hover:border-[#B91C1C]/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </header>

      {/* Main Stage Body */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Focal Stage Hero + 25-Seat Grid (9 cols) */}
        <section className="lg:col-span-9 space-y-6">
          {/* Phase Marquee Banner */}
          <div
            className={`rounded-xl border p-6 sm:p-8 transition-colors ${
              isNightBg
                ? 'border-[#C9A66B]/25 bg-gradient-to-br from-[#12101B] to-[#0B0A10]'
                : phaseInfo.atmosphere === 'vote'
                ? 'border-[#B91C1C]/40 bg-gradient-to-br from-[#231519] to-[#161217]'
                : 'border-[#C9A66B]/35 bg-gradient-to-br from-[#221B15] to-[#161319]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs text-[#C9A66B] font-mono">
                  {isNightBg ? (
                    <Moon className="w-3.5 h-3.5" />
                  ) : phaseInfo.atmosphere === 'vote' ? (
                    <Gavel className="w-3.5 h-3.5 text-[#F87171]" />
                  ) : (
                    <Sun className="w-3.5 h-3.5" />
                  )}
                  <span>Round {snapshot.round}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {alivePlayers.length} Alive / {snapshot.players.length} Seated
                  </span>
                </div>

                <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-[#F3ECE0]">
                  {phaseInfo.title}
                </h1>
                <p className="mt-2.5 text-sm sm:text-base text-[#D6CEC2] leading-relaxed">
                  {phaseInfo.subtitle}
                </p>
              </div>

              <div className="sm:text-right shrink-0 border-t sm:border-t-0 sm:border-l border-white/10 pt-4 sm:pt-0 sm:pl-6">
                <p className="text-xs text-[#A89E91] mb-1">Phase Timer</p>
                <CountdownClock
                  phaseEndsAt={snapshot.phaseEndsAt}
                  serverNow={snapshot.serverNow}
                  isPaused={snapshot.isPaused}
                  remainingMsWhenPaused={snapshot.remainingMsWhenPaused}
                  size="lg"
                />
                <div className="mt-2 text-xs font-mono tabular-nums text-[#C9A66B]">
                  {snapshot.phase === 'ROLE_REVEAL' && (
                    <span>
                      {readyRevealCount} / {snapshot.players.length} Cards Checked
                    </span>
                  )}
                  {snapshot.phase === 'NIGHT' && (
                    <span>
                      {snapshot.nightProgress.submittedCount} / {snapshot.nightProgress.expectedCount} Moves Locked
                    </span>
                  )}
                  {snapshot.phase === 'DAY_DISCUSSION' && (
                    <span>
                      {snapshot.readyToVoteCount} / {Math.ceil(alivePlayers.length / 2)} Ready for Ballot
                    </span>
                  )}
                  {snapshot.phase === 'DAY_VOTE' && (
                    <span>
                      {snapshot.totalVotesCast} / {snapshot.totalAliveCount} Ballots Cast
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Ballot Tallies during DAY_VOTE & VOTE_VERDICT */}
          {(snapshot.phase === 'DAY_VOTE' || snapshot.phase === 'VOTE_VERDICT') && (
            <div className="rounded-xl border border-[#C9A66B]/25 bg-[#18141C] p-5">
              <div className="flex items-baseline justify-between gap-4 mb-4">
                <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
                  Live Ballot Tally
                </h2>
                <span className="font-mono tabular-nums text-xs text-[#A89E91]">
                  {snapshot.totalVotesCast} of {snapshot.totalAliveCount} alive votes cast
                </span>
              </div>

              {snapshot.voteTallies.length === 0 ? (
                <p className="text-sm text-[#A89E91]">
                  Waiting for players to submit their ballots from their phones...
                </p>
              ) : (
                <div className="space-y-3">
                  {snapshot.voteTallies.map((item) => {
                    const isAbstain = item.targetId === 'ABSTAIN';
                    const targetPlayer = snapshot.players.find((p) => p.playerId === item.targetId);
                    const label = isAbstain ? 'Abstain / Skip Elimination' : targetPlayer?.name || 'Unknown';
                    const pct =
                      snapshot.totalAliveCount > 0
                        ? Math.min(100, Math.round((item.count / snapshot.totalAliveCount) * 100))
                        : 0;

                    return (
                      <div key={item.targetId}>
                        <div className="flex items-baseline justify-between gap-2 text-sm mb-1">
                          <span className="font-medium text-[#F3ECE0]">{label}</span>
                          <span className="font-mono tabular-nums text-xs text-[#C9A66B]">
                            {item.count} {item.count === 1 ? 'vote' : 'votes'}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#0E0C10] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${
                              isAbstain ? 'bg-[#6F665D]' : 'bg-[#B91C1C]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-[#8E8479]">
                          Voted by: {item.voters.join(', ')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 25-Seat Responsive Dossier Grid (Strictly Spoiler-Safe) */}
          <div className="rounded-xl border border-[#C9A66B]/20 bg-[#161319] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
              <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
                Speakeasy Roster
              </h2>
              <div className="flex items-center gap-3 text-xs text-[#A89E91] font-mono tabular-nums">
                <span>{alivePlayers.length} Alive</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.players.length - alivePlayers.length} Eliminated</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
              {snapshot.players.map((p, idx) => {
                const revealedMeta = p.revealedRole ? ROLE_META[p.revealedRole] : null;
                return (
                  <div
                    key={p.playerId}
                    className={`rounded-lg border p-3 transition-colors ${
                      p.alive
                        ? 'border-white/10 bg-[#1E1923]'
                        : 'border-white/5 bg-[#110E14] opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            !p.alive
                              ? 'bg-[#6F665D]'
                              : p.connected
                              ? 'bg-[#10B981]'
                              : 'bg-[#D97706]'
                          }`}
                          title={
                            !p.alive
                              ? 'Eliminated'
                              : p.connected
                              ? 'Connected'
                              : 'Reconnecting'
                          }
                        />
                        <p
                          className={`text-sm font-medium truncate ${
                            p.alive ? 'text-[#F3ECE0]' : 'text-[#8E8479] line-through'
                          }`}
                        >
                          {p.name}
                        </p>
                      </div>

                      {!p.connected && p.alive && (
                        <button
                          type="button"
                          onClick={() => onKickPlayer(p.playerId)}
                          title={`Remove disconnected player ${p.name}`}
                          aria-label={`Remove ${p.name}`}
                          className="p-1 text-[#8E8479] hover:text-[#F87171] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      {!p.alive ? (
                        <span className="flex items-center gap-1.5 font-medium">
                          {revealedMeta ? (
                            <>
                              <RoleEmblem
                                role={p.revealedRole!}
                                className={`w-3.5 h-3.5 ${revealedMeta.textClass}`}
                              />
                              <span className={revealedMeta.textClass}>{revealedMeta.name}</span>
                            </>
                          ) : (
                            <span className="text-[#8E8479]">Eliminated</span>
                          )}
                        </span>
                      ) : snapshot.phase === 'ROLE_REVEAL' ? (
                        <span className={p.ready ? 'text-[#34D399]' : 'text-[#A89E91]'}>
                          {p.ready ? 'Ready' : 'Viewing Card'}
                        </span>
                      ) : (
                        <span className="text-[#A89E91]">
                          {p.connected ? 'In Lounge' : 'Reconnecting'}
                        </span>
                      )}

                      <span className="font-mono tabular-nums text-[#6F665D]">#{idx + 1}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Column: Public Chronicle & Active Role Breakdown (3 cols) */}
        <aside className="lg:col-span-3 space-y-6">
          <div className="rounded-xl border border-[#C9A66B]/20 bg-[#161319] p-5">
            <h2 className="font-display text-base font-bold text-[#F3ECE0] mb-3">
              Starting Deck
            </h2>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#F87171]">Mafia</span>
                <span className="font-mono tabular-nums text-[#F3ECE0]">
                  {snapshot.roleSummary.mafia}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#34D399]">Doctor</span>
                <span className="font-mono tabular-nums text-[#F3ECE0]">
                  {snapshot.roleSummary.doctor}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#FBBF24]">Detective</span>
                <span className="font-mono tabular-nums text-[#F3ECE0]">
                  {snapshot.roleSummary.detective}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#DDBB80]">Villagers</span>
                <span className="font-mono tabular-nums text-[#F3ECE0]">
                  {snapshot.roleSummary.villager}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#C9A66B]/20 bg-[#161319] p-5">
            <h2 className="font-display text-base font-bold text-[#F3ECE0] mb-3">
              Public Ledger
            </h2>
            {snapshot.publicChronicle.length === 0 ? (
              <p className="text-xs text-[#8E8479] leading-relaxed">
                Morning headlines and trial verdicts will appear here after Night 1 concludes.
              </p>
            ) : (
              <div className="space-y-3.5 max-h-[420px] overflow-y-auto pr-1">
                {snapshot.publicChronicle.map((entry) => (
                  <div key={entry.id} className="border-b border-white/8 pb-3 last:border-b-0 last:pb-0">
                    <p className="text-[11px] font-mono text-[#C9A66B]">
                      Round {entry.round} · {entry.phase === 'DAWN' ? 'Dawn' : 'Verdict'}
                    </p>
                    <p className="mt-1 text-xs text-[#D6CEC2] leading-relaxed">
                      {entry.headline}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Mid-Game Reconnection QR Modal */}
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
              Reconnect to Room
            </h2>
            <QrInviteCard roomCode={snapshot.roomCode} compact />
          </div>
        </div>
      )}

      {/* Confirm Reset to Lobby Modal */}
      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm reset to lobby"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#C9A66B]/35 bg-[#18141C] p-6 animate-reveal">
            <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
              End Current Match?
            </h2>
            <p className="mt-2 text-sm text-[#BFB5A8]">
              This returns everyone currently connected to the Lobby so you can adjust roles or start fresh.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#D6CEC2] hover:bg-[#241E28] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onReturnToLobby();
                }}
                className="px-4 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#DC2626] cursor-pointer"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
