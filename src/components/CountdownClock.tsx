import { useEffect, useState } from 'react';

interface CountdownClockProps {
  phaseEndsAt: number | null;
  serverNow: number;
  isPaused: boolean;
  remainingMsWhenPaused: number | null;
  size?: 'sm' | 'md' | 'lg';
}

export function CountdownClock({
  phaseEndsAt,
  serverNow,
  isPaused,
  remainingMsWhenPaused,
  size = 'md',
}: CountdownClockProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (isPaused) return remainingMsWhenPaused ?? 0;
    if (!phaseEndsAt) return 0;
    return Math.max(0, phaseEndsAt - serverNow);
  });

  useEffect(() => {
    if (isPaused) {
      setRemainingMs(remainingMsWhenPaused ?? 0);
      return;
    }
    if (!phaseEndsAt) {
      setRemainingMs(0);
      return;
    }

    const clockOffset = serverNow - Date.now();
    const update = () => {
      const estimatedServerNow = Date.now() + clockOffset;
      setRemainingMs(Math.max(0, phaseEndsAt - estimatedServerNow));
    };

    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [phaseEndsAt, serverNow, isPaused, remainingMsWhenPaused]);

  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const formatted = `${mins}:${secs.toString().padStart(2, '0')}`;
  const isUrgent = !isPaused && totalSec > 0 && totalSec <= 10;

  const sizeClass =
    size === 'lg'
      ? 'text-4xl sm:text-5xl font-semibold'
      : size === 'sm'
      ? 'text-base font-medium'
      : 'text-2xl sm:text-3xl font-semibold';

  return (
    <div className="inline-flex items-baseline gap-2 font-mono tabular-nums">
      <span
        className={`${sizeClass} tracking-tight transition-colors ${
          isPaused
            ? 'text-[#A89E91]'
            : isUrgent
            ? 'text-[#F87171]'
            : 'text-[#F3ECE0]'
        }`}
      >
        {formatted}
      </span>
      {isPaused && (
        <span className="text-xs font-sans font-medium text-[#C9A66B] tracking-wide">
          Paused
        </span>
      )}
    </div>
  );
}
