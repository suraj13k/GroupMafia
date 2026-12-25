import { useState } from 'react';
import { ROLE_META, Role } from '../types/game';

export function VelvetAlibiLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="inline-flex items-center gap-2.5 select-none">
        <svg
          width="24"
          height="24"
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M16 2L29 16L16 30L3 16L16 2Z"
            stroke="#C9A66B"
            strokeWidth="1.5"
          />
          <path
            d="M16 7L24 16L16 25L8 16L16 7Z"
            stroke="#C9A66B"
            strokeWidth="1"
            strokeOpacity="0.55"
          />
          <circle cx="16" cy="16" r="3" fill="#C9A66B" />
        </svg>
        <span className="font-display text-base sm:text-lg font-bold tracking-[0.14em] text-[#F3ECE0] whitespace-nowrap">
          VELVET ALIBI
        </span>
      </div>
    );
  }

  return (
    <div className="select-none">
      <svg
        viewBox="0 0 460 112"
        className="w-full max-w-[440px] h-auto overflow-visible"
        role="img"
        aria-label="Velvet Alibi — Speakeasy Mafia"
      >
        <defs>
          <linearGradient id="brassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#EFE1BE" />
            <stop offset="50%" stopColor="#C9A66B" />
            <stop offset="100%" stopColor="#8E6C36" />
          </linearGradient>
        </defs>

        {/* Top Art Deco Chevron Hairline */}
        <path
          d="M4 16 H178 L194 4 L210 16 H250 L266 4 L282 16 H456"
          stroke="url(#brassGrad)"
          strokeWidth="1.2"
          fill="none"
          opacity="0.7"
        />
        <polygon points="230,5 236,11 230,17 224,11" fill="#C9A66B" />

        {/* Main Title Wordmark */}
        <text
          x="230"
          y="66"
          textAnchor="middle"
          fill="#F3ECE0"
          fontFamily="Cinzel, Georgia, serif"
          fontSize="46"
          fontWeight="700"
          letterSpacing="6"
        >
          VELVET ALIBI
        </text>

        {/* Bottom Hairline & Subtitle */}
        <line x1="22" y1="88" x2="128" y2="88" stroke="#C9A66B" strokeWidth="1" opacity="0.5" />
        <text
          x="230"
          y="92"
          textAnchor="middle"
          fill="#C9A66B"
          fontFamily="DM Sans, sans-serif"
          fontSize="12"
          fontWeight="600"
          letterSpacing="3.8"
        >
          SPEAKEASY MAFIA
        </text>
        <line x1="332" y1="88" x2="438" y2="88" stroke="#C9A66B" strokeWidth="1" opacity="0.5" />
      </svg>
    </div>
  );
}

export function RoleEmblem({ role, className = 'w-5 h-5' }: { role: Role; className?: string }) {
  switch (role) {
    case 'MAFIA':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M3 16.5C6.5 15 17.5 15 21 16.5M6.5 15.2L8.2 8.2C8.5 7 9.5 6.5 10.6 7L12 7.7L13.4 7C14.5 6.5 15.5 7 15.8 8.2L17.5 15.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="19.2" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'DOCTOR':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3L19 6V11.8C19 16.3 15.9 20.1 12 21.5C8.1 20.1 5 16.3 5 11.8V6L12 3Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M12 8.5V15.5M8.5 12H15.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'DETECTIVE':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="5.5" stroke="currentColor" strokeWidth="1.75" />
          <path d="M15 15L20 20" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="10.5" cy="10.5" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'VILLAGER':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3L19.5 12L12 21L4.5 12L12 3Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
  }
}

export function RolePortraitImage({
  role,
  className = 'w-full h-full object-cover',
}: {
  role: Role;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const meta = ROLE_META[role];

  if (failed) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${meta.accentHex}30, #141118 75%)`,
        }}
      >
        <RoleEmblem role={role} className={`w-14 h-14 ${meta.textClass}`} />
        <span className="font-display text-lg tracking-wider text-[#F3ECE0]">{meta.name}</span>
      </div>
    );
  }

  return (
    <img
      src={meta.imageUrl}
      alt={`${meta.name} — ${meta.shortTitle} portrait`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
