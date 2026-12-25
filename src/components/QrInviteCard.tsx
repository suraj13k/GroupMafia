import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Link2 } from 'lucide-react';

interface QrInviteCardProps {
  roomCode: string;
  compact?: boolean;
}

export function buildJoinUrl(roomCode: string): string {
  if (typeof window === 'undefined') return `?join=${roomCode}`;
  const url = new URL(window.location.href);
  url.search = `?join=${encodeURIComponent(roomCode)}`;
  url.hash = '';
  return url.toString();
}

export function QrInviteCard({ roomCode, compact = false }: QrInviteCardProps) {
  const [copied, setCopied] = useState(false);
  const joinUrl = buildJoinUrl(roomCode);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback select
    }
  };

  return (
    <div className="flex flex-col items-center text-center">
      {/* Warm ivory archival card stock behind QR for maximum camera scan reliability */}
      <div
        className={`rounded-xl bg-[#F5EFE2] shadow-lg ring-1 ring-[#C9A66B]/40 ${
          compact ? 'p-3' : 'p-4 sm:p-5'
        }`}
      >
        <QRCodeSVG
          value={joinUrl}
          size={compact ? 176 : 220}
          bgColor="#F5EFE2"
          fgColor="#110E14"
          level="M"
          includeMargin={false}
        />
      </div>

      <div className="mt-4 w-full">
        <p className="text-xs text-[#A89E91]">Room Code</p>
        <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-semibold tracking-[0.22em] text-[#F3ECE0]">
          {roomCode}
        </p>

        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-[#C9A66B]/35 bg-[#241E28] text-[#F3ECE0] hover:bg-[#2E2733] hover:border-[#C9A66B]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
                <span>Invite Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#C9A66B]" />
                <span>Copy Join Link</span>
              </>
            )}
          </button>
        </div>

        <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-[#8E8479] max-w-[260px] mx-auto">
          <Link2 className="w-3 h-3 shrink-0" />
          <span className="truncate">Scan with phone camera to join directly</span>
        </p>
      </div>
    </div>
  );
}
