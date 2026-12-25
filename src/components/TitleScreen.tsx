import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, QrCode, Users, Volume2, X } from 'lucide-react';
import { BACKDROP_IMAGE_URL, ROLE_META, Role } from '../types/game';
import { RoleEmblem, RolePortraitImage, VelvetAlibiLogo } from './NoirArtwork';

interface TitleScreenProps {
  initialJoinCode: string;
  onHostRoom: () => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  errorBanner?: string | null;
  onDismissError?: () => void;
}

const CLASSIC_ROLES: Role[] = ['MAFIA', 'DOCTOR', 'DETECTIVE', 'VILLAGER'];

export function TitleScreen({
  initialJoinCode,
  onHostRoom,
  onJoinRoom,
  errorBanner,
  onDismissError,
}: TitleScreenProps) {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('velvet_alibi_last_name') || '';
    } catch {
      return '';
    }
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [activeTab, setActiveTab] = useState<'host' | 'join'>(
    initialJoinCode ? 'join' : 'host'
  );

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      setActiveTab('join');
    }
  }, [initialJoinCode]);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedCode = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cleanedName = playerName.trim();
    if (!cleanedName) {
      setFormError('Enter your name before taking a seat.');
      return;
    }
    if (cleanedCode.length < 4) {
      setFormError('Enter the 6-character room code shown on the host screen.');
      return;
    }
    setFormError(null);
    try {
      localStorage.setItem('velvet_alibi_last_name', cleanedName);
    } catch {
      // ignore storage errors
    }
    onJoinRoom(cleanedCode, cleanedName);
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#0E0C10] flex flex-col justify-between">
      {/* Atmospheric 1920s Speakeasy Key Art Backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none">
        {!backdropFailed ? (
          <img
            src={BACKDROP_IMAGE_URL}
            alt="1920s noir speakeasy card table illuminated by a warm brass lamp"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="w-full h-full object-cover object-right opacity-75"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at 75% 40%, rgba(201,166,107,0.18), rgba(14,12,16,0.98) 65%)',
            }}
          />
        )}
        {/* Measured scrim ensuring >= 4.5:1 contrast over left focal column */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0E0C10] via-[#0E0C10]/85 to-[#0E0C10]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0C10] via-transparent to-[#0E0C10]/55" />
      </div>

      {/* Minimal Top HUD Row (Rules button only — no website navbar) */}
      <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
        <div className="text-xs text-[#A89E91] flex items-center gap-2">
          <span>Classic Mafia</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Up to 25 Players</span>
        </div>

        <button
          type="button"
          onClick={() => setShowRules(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#F3ECE0] bg-[#1A161D]/85 border border-[#C9A66B]/30 rounded-lg hover:border-[#C9A66B]/65 hover:bg-[#241E28] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#C9A66B]" />
          <span>Rules & Roles</span>
        </button>
      </div>

      {/* Main Centered Left-Weighted Title & Entry Shell */}
      <main className="relative z-10 flex-1 flex items-center px-6 sm:px-10 lg:px-16 py-8">
        <div className="w-full max-w-xl animate-reveal">
          <VelvetAlibiLogo />

          <p className="mt-4 text-base text-[#D6CEC2] leading-relaxed max-w-md">
            Host an automated speakeasy Mafia table for up to 25 players over PeerJS. Scan the host QR code to join from any phone—no human narrator required.
          </p>

          {errorBanner && (
            <div className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-[#B91C1C]/60 bg-[#2A1417]/90 px-4 py-3 text-sm text-[#FCA5A5]">
              <span>{errorBanner}</span>
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  className="text-[#FCA5A5] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Mode Tabs: Host vs Join */}
          <div className="mt-7 rounded-xl border border-[#C9A66B]/25 bg-[#161319]/92 p-5 sm:p-6 shadow-2xl">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0E0C10] border border-white/5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('host');
                  setFormError(null);
                }}
                className={`py-2.5 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'host'
                    ? 'bg-[#25202B] text-[#F3ECE0] ring-1 ring-[#C9A66B]/40'
                    : 'text-[#A89E91] hover:text-[#F3ECE0]'
                }`}
              >
                Host a Room
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('join');
                  setFormError(null);
                }}
                className={`py-2.5 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'join'
                    ? 'bg-[#25202B] text-[#F3ECE0] ring-1 ring-[#C9A66B]/40'
                    : 'text-[#A89E91] hover:text-[#F3ECE0]'
                }`}
              >
                Join with Code
              </button>
            </div>

            {activeTab === 'host' ? (
              <div className="mt-5">
                <p className="text-sm text-[#D6CEC2] leading-relaxed">
                  Opens a live QR lobby ready for up to 25 phones. Choose{' '}
                  <strong className="font-semibold text-[#F3ECE0]">
                    Auto-Moderator Only
                  </strong>{' '}
                  to run a voice-narrated shared display without playing, or join the table yourself.
                </p>

                <div className="mt-4 grid grid-cols-3 gap-3 text-xs text-[#A89E91] border-t border-white/8 pt-4">
                  <div className="flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-[#C9A66B] shrink-0" />
                    <span>Instant QR Join</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-[#C9A66B] shrink-0" />
                    <span>Voice Narrator</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#C9A66B] shrink-0" />
                    <span>4–25 Players</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onHostRoom}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-lg bg-[#C9A66B] text-[#110E14] font-semibold text-sm tracking-wide hover:bg-[#DDBB80] active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>Open Speakeasy Room</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="join-name"
                    className="block text-xs font-medium text-[#BFB5A8] mb-1.5"
                  >
                    Your Name at the Table
                  </label>
                  <input
                    id="join-name"
                    type="text"
                    maxLength={22}
                    autoComplete="nickname"
                    placeholder="e.g. Clara, Vincent, Sam"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    className="w-full rounded-lg bg-[#0E0C10] border border-[#C9A66B]/30 px-3.5 py-2.5 text-base sm:text-sm text-[#F3ECE0] placeholder:text-[#6F665D] focus:outline-none focus:border-[#C9A66B] focus:ring-1 focus:ring-[#C9A66B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="join-code"
                    className="block text-xs font-medium text-[#BFB5A8] mb-1.5"
                  >
                    Room Code
                  </label>
                  <input
                    id="join-code"
                    type="text"
                    maxLength={8}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="6-LETTER CODE"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="w-full rounded-lg bg-[#0E0C10] border border-[#C9A66B]/30 px-3.5 py-2.5 font-mono tabular-nums tracking-[0.2em] uppercase text-base sm:text-sm text-[#F3ECE0] placeholder:text-[#6F665D] placeholder:tracking-normal focus:outline-none focus:border-[#C9A66B] focus:ring-1 focus:ring-[#C9A66B]"
                  />
                </div>

                {formError && (
                  <p className="text-xs text-[#F87171]">{formError}</p>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-lg bg-[#C9A66B] text-[#110E14] font-semibold text-sm tracking-wide hover:bg-[#DDBB80] active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>Join Table</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      {/* Single flat control-hint footer line */}
      <div className="relative z-10 px-6 sm:px-10 pb-5 text-xs text-[#8E8479] flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>Scan QR on phone to join</span>
        <span aria-hidden="true">·</span>
        <span>Classic roles: Mafia, Doctor, Detective, Villager</span>
        <span aria-hidden="true">·</span>
        <span>PeerJS Cloud P2P</span>
      </div>

      {/* Rules & Illustrated Classic Roles Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Velvet Alibi Rules and Roles"
        >
          <div className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-xl border border-[#C9A66B]/35 bg-[#161319] p-6 sm:p-8 shadow-2xl animate-reveal">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#F3ECE0]">
                  How Velvet Alibi Plays
                </h2>
                <p className="mt-1 text-sm text-[#A89E91]">
                  Classic 4-role social deduction moderated automatically for 4 to 25 players.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="Close rules"
                className="p-2 rounded-lg text-[#A89E91] hover:text-[#F3ECE0] hover:bg-[#241E28] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {CLASSIC_ROLES.map((role) => {
                const meta = ROLE_META[role];
                return (
                  <div
                    key={role}
                    className={`rounded-lg border ${meta.borderClass} bg-[#1E1922] overflow-hidden flex flex-col`}
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden bg-[#120F15]">
                      <RolePortraitImage role={role} />
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col">
                      <div className="flex items-center gap-2">
                        <RoleEmblem role={role} className={`w-4 h-4 ${meta.textClass} shrink-0`} />
                        <h3 className="font-display text-sm font-bold text-[#F3ECE0]">
                          {meta.name}
                        </h3>
                      </div>
                      <p className="mt-1 text-[11px] text-[#A89E91]">{meta.shortTitle}</p>
                      <p className="mt-2 text-xs text-[#D6CEC2] leading-relaxed">
                        {meta.objective}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-white/10 pt-5 text-xs text-[#D6CEC2] leading-relaxed">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#C9A66B]">
                  01. Auto-Moderator Stage
                </h3>
                <p className="mt-1.5 text-[#BFB5A8]">
                  In Auto-Moderator Only mode, the host device never joins the roster or receives a role. Place it on a table or TV—it speaks cues, tracks votes, and keeps secrets hidden.
                </p>
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[#C9A66B]">
                  02. Silent Night Phase
                </h3>
                <p className="mt-1.5 text-[#BFB5A8]">
                  Mafia, Doctor, and Detective act simultaneously on their phones. Villagers get an optional decoy tap so nearby players never guess roles by screen clicks.
                </p>
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[#C9A66B]">
                  03. Day Debate & Ballot
                </h3>
                <p className="mt-1.5 text-[#BFB5A8]">
                  Dawn announces who survived or fell. Discuss alibis, tap Ready to Vote when consensus forms, and eliminate suspects until Town clears the Mafia or Mafia outnumbers Town.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="px-5 py-2.5 rounded-lg bg-[#C9A66B] text-[#110E14] text-sm font-semibold hover:bg-[#DDBB80] transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
