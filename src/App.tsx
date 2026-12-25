import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ArrowLeft, ShieldAlert } from 'lucide-react';
import {
  AuthoritativeRoomState,
  ClientStateSnapshot,
  HostMode,
  RoleCounts,
  SpeedPreset,
} from './types/game';
import { HostConnectionStatus, PeerHostController } from './engine/peerHost';
import { ClientConnectionStatus, PeerClientController } from './engine/peerClient';
import {
  SavedHostSession,
  clearHostSession,
  clearPlayerSession,
  loadHostSession,
  loadPlayerSession,
  savePlayerSession,
} from './engine/sessionStorage';
import { TitleScreen } from './components/TitleScreen';
import { HostLobby } from './components/HostLobby';
import { HostStageView } from './components/HostStageView';
import { PlayerGameView } from './components/PlayerGameView';
import { VictoryChronicleModal } from './components/VictoryChronicleModal';
import { VelvetAlibiLogo } from './components/NoirArtwork';

type AppSessionMode = 'title' | 'host' | 'player';

function readInitialJoinCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('join') || '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function clearJoinParamFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('join')) {
      url.searchParams.delete('join');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // ignore
  }
}

export default function App() {
  const [sessionMode, setSessionMode] = useState<AppSessionMode>('title');
  const [initialJoinCode, setInitialJoinCode] = useState<string>(() => readInitialJoinCodeFromUrl());
  const [titleError, setTitleError] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [resumeBanner, setResumeBanner] = useState<string | null>(null);

  // Host state
  const hostControllerRef = useRef<PeerHostController | null>(null);
  const [hostStatus, setHostStatus] = useState<HostConnectionStatus>('initializing');
  const [hostError, setHostError] = useState<string | null>(null);
  const [hostSnapshot, setHostSnapshot] = useState<ClientStateSnapshot | null>(null);
  const [hostRawState, setHostRawState] = useState<AuthoritativeRoomState | null>(null);
  const [hostDisplayName, setHostDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('velvet_alibi_host_name') || 'Host';
    } catch {
      return 'Host';
    }
  });

  // Client player state
  const clientControllerRef = useRef<PeerClientController | null>(null);
  const [clientStatus, setClientStatus] = useState<ClientConnectionStatus>('connecting');
  const [clientStatusMsg, setClientStatusMsg] = useState<string | null>(null);
  const [clientSnapshot, setClientSnapshot] = useState<ClientStateSnapshot | null>(null);

  const cleanupControllers = useCallback(() => {
    hostControllerRef.current?.destroy();
    hostControllerRef.current = null;
    clientControllerRef.current?.destroy();
    clientControllerRef.current = null;
    setHostSnapshot(null);
    setHostRawState(null);
    setHostError(null);
    setClientSnapshot(null);
    setClientStatusMsg(null);
    setResumeBanner(null);
  }, []);

  const startHostSession = useCallback(
    (restored?: SavedHostSession | null) => {
      cleanupControllers();
      clearPlayerSession();
      setTitleError(null);
      setShowLeaveConfirm(false);
      setSessionMode('host');
      if (restored) {
        setResumeBanner(
          restored.state.phase !== 'LOBBY' && restored.state.phase !== 'GAME_OVER'
            ? `Resumed room ${restored.state.roomCode}. Timer paused briefly while players reconnect.`
            : `Resumed host lobby ${restored.state.roomCode}.`
        );
      }

      const controller = new PeerHostController(
        {
          onStateChange: (snapshot, raw) => {
            setHostSnapshot(snapshot);
            setHostRawState({ ...raw, settings: { ...raw.settings } });
          },
          onStatusChange: (status, errMsg) => {
            setHostStatus(status);
            setHostError(errMsg || null);
          },
        },
        restored
      );
      hostControllerRef.current = controller;
      controller.init();
    },
    [cleanupControllers]
  );

  const handleHostRoom = useCallback(() => {
    clearHostSession();
    startHostSession(null);
  }, [startHostSession]);

  const handleJoinRoom = useCallback(
    (roomCode: string, playerName: string, isAutoResume = false) => {
      const cleanCode = roomCode.trim().toUpperCase();
      const cleanName = playerName.trim();
      cleanupControllers();
      clearHostSession();
      savePlayerSession(cleanCode, cleanName);
      setTitleError(null);
      setShowLeaveConfirm(false);
      setSessionMode('player');
      setClientStatus('connecting');
      setClientStatusMsg(
        isAutoResume
          ? `Resuming your seat in room ${cleanCode}...`
          : `Dialing room ${cleanCode}...`
      );
      if (isAutoResume) {
        setResumeBanner(`Resumed your seat in room ${cleanCode} as ${cleanName}.`);
      }

      const controller = new PeerClientController(cleanCode, cleanName, {
        onStateSync: (snapshot) => {
          setClientSnapshot(snapshot);
        },
        onStatusChange: (status, msg) => {
          setClientStatus(status);
          setClientStatusMsg(msg || null);
          if (status === 'rejected' || status === 'kicked' || status === 'room_closed') {
            cleanupControllers();
            clearPlayerSession(true);
            clearJoinParamFromUrl();
            setInitialJoinCode('');
            setShowLeaveConfirm(false);
            setTitleError(
              msg ||
                (status === 'room_closed'
                  ? 'The host closed the room.'
                  : 'Disconnected from room.')
            );
            setSessionMode('title');
          }
        },
      });
      clientControllerRef.current = controller;
      controller.connect();
    },
    [cleanupControllers]
  );

  // Auto-resume active Host or Player session if user accidentally closed/refreshed or re-scanned same QR
  const didCheckResumeRef = useRef(false);
  useEffect(() => {
    if (didCheckResumeRef.current) return;
    didCheckResumeRef.current = true;

    const savedPlayer = loadPlayerSession();
    const savedHost = loadHostSession();

    if (initialJoinCode) {
      if (savedPlayer && savedPlayer.roomCode === initialJoinCode) {
        handleJoinRoom(savedPlayer.roomCode, savedPlayer.playerName, true);
      }
      return;
    }

    if (savedHost && (!savedPlayer || savedHost.savedAt >= savedPlayer.savedAt)) {
      startHostSession(savedHost);
    } else if (savedPlayer) {
      handleJoinRoom(savedPlayer.roomCode, savedPlayer.playerName, true);
    }
  }, [initialJoinCode, handleJoinRoom, startHostSession]);

  // Prevent accidental browser Back navigation and accidental tab close/reload while in a room
  useEffect(() => {
    if (sessionMode === 'title') return;

    // Push a guard state onto browser history so Back triggers popstate instead of leaving the app
    try {
      window.history.pushState({ velvetAlibiGuard: true }, '', window.location.href);
    } catch {
      // ignore if restricted by sandbox
    }

    const handlePopState = () => {
      try {
        window.history.pushState({ velvetAlibiGuard: true }, '', window.location.href);
      } catch {
        // ignore
      }
      setShowLeaveConfirm(true);
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [sessionMode]);

  // Cleanup controllers only on unmount
  useEffect(() => {
    return () => {
      hostControllerRef.current?.destroy();
      clientControllerRef.current?.destroy();
    };
  }, []);

  const confirmAndLeaveToTitle = () => {
    setShowLeaveConfirm(false);

    if (sessionMode === 'host' && hostControllerRef.current) {
      // Broadcast ROOM_CLOSED to every connected player before tearing down PeerJS
      const host = hostControllerRef.current;
      hostControllerRef.current = null;
      host.closeRoom('The host closed the room.');
      // Clear saved host session AFTER closeRoom marks the host closing so nothing re-saves it
      clearHostSession(true);
    } else if (sessionMode === 'player') {
      clientControllerRef.current?.destroy();
      clientControllerRef.current = null;
      clearPlayerSession(false);
    }

    cleanupControllers();
    clearJoinParamFromUrl();
    setInitialJoinCode('');
    setSessionMode('title');
  };

  const requestLeaveToTitle = () => {
    // If the player hasn't even connected yet, let them go back without extra friction
    if (sessionMode === 'player' && !clientSnapshot) {
      confirmAndLeaveToTitle();
      return;
    }
    if (sessionMode === 'host' && !hostSnapshot) {
      confirmAndLeaveToTitle();
      return;
    }
    setShowLeaveConfirm(true);
  };

  const leaveModal = showLeaveConfirm ? (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={sessionMode === 'host' ? 'Confirm closing room' : 'Confirm leaving table'}
    >
      <div className="w-full max-w-sm rounded-xl border border-[#C9A66B]/40 bg-[#18141C] p-6 shadow-2xl animate-reveal">
        <div className="flex items-center gap-2.5 text-[#C9A66B]">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <h2 className="font-display text-lg font-bold text-[#F3ECE0]">
            {sessionMode === 'host' ? 'Close Speakeasy Room?' : 'Leave the Table?'}
          </h2>
        </div>

        <p className="mt-2.5 text-sm text-[#BFB5A8] leading-relaxed">
          {sessionMode === 'host'
            ? 'Closing the room will end the session for all connected players. If you only pressed Back by mistake, stay in the game.'
            : 'Leaving now will disconnect you from this match. If you pressed Back by mistake, tap Stay in Game—your seat and role are safe.'}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setShowLeaveConfirm(false)}
            className="px-4 py-2.5 rounded-lg bg-[#C9A66B] text-[#110E14] text-xs font-semibold hover:bg-[#DDBB80] transition-colors cursor-pointer whitespace-nowrap"
          >
            Stay in Game
          </button>
          <button
            type="button"
            onClick={confirmAndLeaveToTitle}
            className="px-4 py-2.5 rounded-lg border border-[#B91C1C]/60 bg-[#2A1417] text-[#FCA5A5] text-xs font-semibold hover:bg-[#B91C1C] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {sessionMode === 'host' ? 'Close Room' : 'Leave Table'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const resumeToast = resumeBanner ? (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] rounded-lg border border-[#C9A66B]/45 bg-[#1B1620]/95 px-4 py-3 shadow-xl flex items-center justify-between gap-3 text-xs text-[#F3ECE0] animate-reveal">
      <span>{resumeBanner}</span>
      <button
        type="button"
        onClick={() => setResumeBanner(null)}
        className="text-[#C9A66B] font-semibold hover:text-[#DDBB80] cursor-pointer whitespace-nowrap shrink-0"
      >
        Dismiss
      </button>
    </div>
  ) : null;

  // 1. TITLE SCREEN
  if (sessionMode === 'title') {
    return (
      <TitleScreen
        initialJoinCode={initialJoinCode}
        onHostRoom={handleHostRoom}
        onJoinRoom={(code, name) => handleJoinRoom(code, name, false)}
        errorBanner={titleError}
        onDismissError={() => setTitleError(null)}
      />
    );
  }

  // 2. HOST SESSION (Auto-Moderator Only Stage OR Host & Play)
  if (sessionMode === 'host') {
    if (!hostSnapshot || !hostRawState) {
      return (
        <div className="min-h-[100dvh] w-full bg-[#0E0C10] text-[#F3ECE0] flex flex-col items-center justify-center p-6 text-center">
          <VelvetAlibiLogo compact />
          <div className="mt-6 flex items-center gap-2.5 text-sm text-[#BFB5A8]">
            <RefreshCw className="w-4 h-4 animate-spin text-[#C9A66B]" />
            <span>{hostError || 'Opening speakeasy room on PeerJS Cloud...'}</span>
          </div>
          <button
            type="button"
            onClick={confirmAndLeaveToTitle}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-xs text-[#D6CEC2] hover:bg-[#1E1922] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Title</span>
          </button>
          {leaveModal}
        </div>
      );
    }

    const host = hostControllerRef.current;

    if (hostSnapshot.phase === 'LOBBY') {
      return (
        <>
          <HostLobby
            snapshot={hostSnapshot}
            rawState={hostRawState}
            connectionStatus={hostStatus}
            connectionError={hostError}
            hostDisplayName={hostDisplayName}
            onChangeHostDisplayName={(name) => {
              setHostDisplayName(name);
              try {
                localStorage.setItem('velvet_alibi_host_name', name);
              } catch {
                // ignore
              }
              host?.setHostPlayerName(name);
            }}
            onChangeHostMode={(mode: HostMode) => host?.setHostMode(mode, hostDisplayName)}
            onUpdateRoleCounts={(counts: RoleCounts) => host?.setRoleCounts(counts)}
            onResetAutoScale={() => host?.resetAutoRoleScaling()}
            onChangeSpeedPreset={(preset: SpeedPreset) => host?.setSpeedPreset(preset)}
            onToggleRevealOnDeath={(val) => host?.setRevealRoleOnDeath(val)}
            onToggleConsecutiveProtect={(val) => host?.setAllowConsecutiveProtect(val)}
            onChangeAudio={(voice, sfx) => host?.setAudioPreferences(voice, sfx)}
            onKickPlayer={(id) => host?.kickPlayer(id)}
            onStartMatch={() => host?.startMatch() ?? null}
            onLeaveRoom={requestLeaveToTitle}
          />
          {resumeToast}
          {leaveModal}
        </>
      );
    }

    if (hostSnapshot.phase === 'GAME_OVER') {
      return (
        <>
          <VictoryChronicleModal
            snapshot={hostSnapshot}
            isHost={true}
            onPlayAgain={() => host?.playAgain()}
            onLeave={requestLeaveToTitle}
          />
          {resumeToast}
          {leaveModal}
        </>
      );
    }

    // Active Match: Auto-Moderator Only (Does Not Play) vs Host & Play
    if (hostRawState.settings.hostMode === 'auto-moderator') {
      return (
        <>
          <HostStageView
            snapshot={hostSnapshot}
            rawState={hostRawState}
            onTogglePause={() => host?.togglePause()}
            onAdvancePhase={() => host?.advancePhase()}
            onRepeatNarration={() => host?.repeatNarration()}
            onChangeAudio={(voice, sfx) => host?.setAudioPreferences(voice, sfx)}
            onKickPlayer={(id) => host?.kickPlayer(id)}
            onReturnToLobby={() => host?.playAgain()}
          />
          {resumeToast}
          {leaveModal}
        </>
      );
    }

    return (
      <>
        <PlayerGameView
          snapshot={hostSnapshot}
          connectionStatus="connected"
          onRoleReady={() => host?.localRoleReady()}
          onNightAction={(targetId) => host?.localNightAction(targetId)}
          onVillagerDecoy={() => host?.localVillagerDecoy()}
          onReadyToVote={(ready) => host?.localReadyToVote(ready)}
          onDayVote={(targetId) => host?.localDayVote(targetId)}
          onLeave={requestLeaveToTitle}
          hostPlayExtras={{
            voiceEnabled: hostRawState.settings.voiceNarrationEnabled,
            sfxEnabled: hostRawState.settings.sfxEnabled,
            onTogglePause: () => host?.togglePause(),
            onAdvancePhase: () => host?.advancePhase(),
            onRepeatNarration: () => host?.repeatNarration(),
            onChangeAudio: (voice, sfx) => host?.setAudioPreferences(voice, sfx),
            onReturnToLobby: () => host?.playAgain(),
          }}
        />
        {resumeToast}
        {leaveModal}
      </>
    );
  }

  // 3. REMOTE PLAYER SESSION
  if (!clientSnapshot) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#0E0C10] text-[#F3ECE0] flex flex-col items-center justify-center p-6 text-center">
        <VelvetAlibiLogo compact />
        <div className="mt-6 flex items-center gap-2.5 text-sm text-[#BFB5A8]">
          <RefreshCw className="w-4 h-4 animate-spin text-[#C9A66B]" />
          <span>{clientStatusMsg || 'Connecting to speakeasy table...'}</span>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => clientControllerRef.current?.reconnectNow(false)}
            className="px-4 py-2.5 rounded-lg bg-[#C9A66B] text-[#110E14] text-xs font-semibold hover:bg-[#DDBB80] cursor-pointer whitespace-nowrap"
          >
            Retry Direct
          </button>
          <button
            type="button"
            onClick={() => clientControllerRef.current?.reconnectNow(true)}
            className="px-4 py-2.5 rounded-lg border border-[#C9A66B]/45 bg-[#231D27] text-[#F3ECE0] text-xs font-medium hover:bg-[#2F2735] cursor-pointer whitespace-nowrap"
          >
            Try Mobile Relay
          </button>
          <button
            type="button"
            onClick={confirmAndLeaveToTitle}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/15 text-xs text-[#D6CEC2] hover:bg-[#1E1922] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
        {leaveModal}
      </div>
    );
  }

  if (clientSnapshot.phase === 'GAME_OVER') {
    return (
      <>
        <VictoryChronicleModal
          snapshot={clientSnapshot}
          isHost={false}
          onLeave={requestLeaveToTitle}
        />
        {resumeToast}
        {leaveModal}
      </>
    );
  }

  const client = clientControllerRef.current;

  return (
    <>
      <PlayerGameView
        snapshot={clientSnapshot}
        connectionStatus={clientStatus}
        connectionMessage={clientStatusMsg}
        onReconnectNow={() => client?.reconnectNow()}
        onRoleReady={() => client?.sendRoleReady()}
        onNightAction={(targetId) => client?.sendNightAction(targetId)}
        onVillagerDecoy={() => client?.sendVillagerDecoy()}
        onReadyToVote={(ready) => client?.sendReadyToVote(ready)}
        onDayVote={(targetId) => client?.sendDayVote(targetId)}
        onLeave={requestLeaveToTitle}
      />
      {resumeToast}
      {leaveModal}
    </>
  );
}
