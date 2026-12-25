import { RotateCcw, LogOut, Trophy, Skull } from 'lucide-react';
import { ClientStateSnapshot, ROLE_META } from '../types/game';
import { RoleEmblem } from './NoirArtwork';

interface VictoryChronicleModalProps {
  snapshot: ClientStateSnapshot;
  isHost: boolean;
  onPlayAgain?: () => void;
  onLeave: () => void;
}

export function VictoryChronicleModal({
  snapshot,
  isHost,
  onPlayAgain,
  onLeave,
}: VictoryChronicleModalProps) {
  const isTownWin = snapshot.winner === 'TOWN';

  return (
    <div className="min-h-[100dvh] w-full bg-[#0E0C10] text-[#F3ECE0] flex flex-col items-center px-4 sm:px-8 py-8">
      <div className="w-full max-w-5xl space-y-6 animate-reveal">
        {/* Victory Banner */}
        <section
          className={`rounded-xl border p-6 sm:p-8 text-center ${
            isTownWin
              ? 'border-[#C9A66B]/55 bg-gradient-to-b from-[#231D16] to-[#161319]'
              : 'border-[#B91C1C]/60 bg-gradient-to-b from-[#2A1317] to-[#161319]'
          }`}
        >
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full border border-white/15 bg-[#0E0C10]/70 mb-4">
            {isTownWin ? (
              <Trophy className="w-6 h-6 text-[#C9A66B]" />
            ) : (
              <Skull className="w-6 h-6 text-[#F87171]" />
            )}
          </div>

          <p className="text-xs font-mono tracking-[0.2em] uppercase text-[#C9A66B]">
            Case Closed · Round {snapshot.round}
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-5xl font-bold text-[#F3ECE0]">
            {isTownWin ? 'Town Wins the Night' : 'The Syndicate Claims the Lounge'}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#D6CEC2] max-w-xl mx-auto">
            {isTownWin
              ? 'Every hidden Mafia member has been uncovered. The speakeasy returns to peaceful hands.'
              : 'The Mafia outnumbers the remaining patrons and takes complete control of the table.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {isHost && onPlayAgain ? (
              <button
                type="button"
                onClick={onPlayAgain}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#C9A66B] text-[#110E14] text-sm font-semibold hover:bg-[#DDBB80] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again (Keep Room)</span>
              </button>
            ) : (
              <p className="text-xs text-[#A89E91]">
                Waiting for the host to start a fresh match in room{' '}
                <span className="font-mono text-[#C9A66B]">{snapshot.roomCode}</span>...
              </p>
            )}

            <button
              type="button"
              onClick={onLeave}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-white/15 bg-[#1A161D] text-sm font-medium text-[#D6CEC2] hover:bg-[#241E28] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>{isHost ? 'Close Room' : 'Leave Table'}</span>
            </button>
          </div>
        </section>

        {/* Full Cast Identity Reveal */}
        <section className="rounded-xl border border-[#C9A66B]/25 bg-[#161319] p-6">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 className="font-display text-xl font-bold text-[#F3ECE0]">
              Full Cast Dossier
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#A89E91]">
              {snapshot.players.length} Players
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {snapshot.players.map((p) => {
              const role = p.revealedRole ?? 'VILLAGER';
              const meta = ROLE_META[role];
              return (
                <div
                  key={p.playerId}
                  className={`rounded-lg border p-3.5 bg-[#120F15] ${meta.borderClass} ${
                    !p.alive ? 'opacity-80' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[#F3ECE0] truncate">
                      {p.name}
                    </span>
                    <RoleEmblem role={role} className={`w-4 h-4 shrink-0 ${meta.textClass}`} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${meta.textClass}`}>{meta.name}</span>
                    <span className="text-[#8E8479] font-mono tabular-nums text-[11px]">
                      {p.alive
                        ? 'Survived'
                        : p.eliminatedBy === 'MAFIA'
                        ? `Night ${p.eliminatedRound}`
                        : `Voted R${p.eliminatedRound}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Complete Night-by-Night Chronicle */}
        {snapshot.publicChronicle.length > 0 && (
          <section className="rounded-xl border border-[#C9A66B]/25 bg-[#161319] p-6">
            <h2 className="font-display text-xl font-bold text-[#F3ECE0] mb-4">
              Match Chronicle
            </h2>
            <div className="divide-y divide-white/8">
              {[...snapshot.publicChronicle].reverse().map((entry) => (
                <div key={entry.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 text-xs text-[#C9A66B] font-mono">
                    <span>Round {entry.round}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.phase === 'DAWN' ? 'Dawn Report' : 'Day Verdict'}</span>
                  </div>
                  <p className="mt-1 text-sm text-[#F3ECE0]">{entry.headline}</p>
                  {entry.secretDetail && (
                    <p className="mt-1 text-xs text-[#A89E91]">{entry.secretDetail}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
