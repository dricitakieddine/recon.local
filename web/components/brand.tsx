import { cn } from "@/lib/utils";

/**
 * VEYLSINT mark: an obsidian intel globe cut by a signal "V".
 * Original geometry, drawn as inline SVG so it scales and prints.
 */
export function BrandMark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="VEYLSINT mark"
    >
      <defs>
        <linearGradient id="vey-signal" x1="10" y1="8" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#86efac" />
          <stop offset=".55" stopColor="#4ade80" />
          <stop offset="1" stopColor="#16a34a" />
        </linearGradient>
        <radialGradient id="vey-core" cx="0" cy="0" r="1" gradientTransform="translate(32 32) rotate(90) scale(24)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0b1711" />
          <stop offset="1" stopColor="#040705" />
        </radialGradient>
      </defs>
      <path d="M32 3.5 55.5 17v30L32 60.5 8.5 47V17L32 3.5Z" fill="url(#vey-core)" stroke="#1b3327" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="18.5" stroke="#2b4a39" strokeWidth=".8" opacity=".7" />
      <path d="M13.8 32h36.4" stroke="#2b4a39" strokeWidth=".8" opacity=".65" />
      <path d="M32 13.5c6.2 5.2 9.6 11.4 9.6 18.5S38.2 45.3 32 50.5c-6.2-5.2-9.6-11.4-9.6-18.5S25.8 18.7 32 13.5Z" stroke="#2b4a39" strokeWidth=".8" opacity=".65" />
      <path d="M18.5 16.5 32 43.5l13.5-27" stroke="url(#vey-signal)" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M26.5 32.8 32 43.5l5.5-10.7" stroke="#031007" strokeWidth="1.1" strokeLinecap="round" opacity=".55" />
      <circle cx="32" cy="44" r="2.4" fill="#4ade80" />
      <circle cx="32" cy="44" r="5" stroke="#4ade80" strokeWidth=".7" opacity=".45" />
      <path d="M48 14.5h4.2M50.1 12.4v4.2" stroke="#86efac" strokeWidth=".8" opacity=".55" />
      <path d="M11.5 47.5h3.4M13.2 45.8v3.4" stroke="#86efac" strokeWidth=".8" opacity=".4" />
    </svg>
  );
}

export function BrandWordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("flex items-baseline gap-2", className)}>
      <span className="font-mono text-[15px] font-semibold tracking-[0.26em] text-foreground">VEYLSINT</span>
      {!compact && <span className="hidden font-mono text-[8px] uppercase tracking-[0.22em] text-muted-foreground xl:inline">open intelligence</span>}
    </span>
  );
}

export function BrandLockup({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <BrandMark size={30} />
      <span className="flex flex-col leading-none">
        <BrandWordmark />
        <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.28em] text-muted-foreground">the world of open intelligence</span>
      </span>
    </span>
  );
}
