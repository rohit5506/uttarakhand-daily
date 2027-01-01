import React from "react";

interface ShikharSetuLogoProps {
  variant?: "icon" | "lockup";
  size?: number;
  showHindi?: boolean;
  className?: string;
}

export function ShikharSetuMark({
  size = 36,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <clipPath id="shikharsetu-disc-clip">
          <circle cx="64" cy="64" r="56" />
        </clipPath>
      </defs>

      {/* Outer solid charcoal disc + subtle dark-mode ring */}
      <circle
        cx="64"
        cy="64"
        r="60"
        fill="#18181B"
        className="stroke-transparent dark:stroke-white/20"
        strokeWidth="2"
      />

      <g clipPath="url(#shikharsetu-disc-clip)">
        {/* Rising saffron sun behind center peak */}
        <path d="M 42 54 A 22 22 0 0 1 86 54 Z" fill="#F59E0B" />

        {/* Crisp #18181B halo gap separating rising sun from center peak */}
        <path d="M 64 21 L 90 64 L 38 64 Z" fill="#18181B" />

        {/* Three-peak mountain range cutout */}
        <path d="M 20 64 L 37 41 L 52 64 Z" fill="#FFFFFF" />
        <path d="M 76 64 L 91 41 L 108 64 Z" fill="#FFFFFF" />
        <path d="M 64 26 L 85 64 L 43 64 Z" fill="#FFFFFF" />

        {/* Straight horizontal divider bar */}
        <rect x="8" y="64" width="112" height="6" fill="#18181B" />

        {/* Bridge span with curved bottom edge */}
        <path
          d="M 12 70 L 116 70 L 116 91 Q 90 98 64 98 Q 38 98 12 91 Z"
          fill="#FFFFFF"
        />

        {/* Bold centered semicircle arch cutout */}
        <path d="M 44 102 A 20 20 0 0 1 84 102 Z" fill="#18181B" />
      </g>
    </svg>
  );
}

export function ShikharSetuLogo({
  variant = "icon",
  size = 36,
  showHindi = false,
  className = "",
}: ShikharSetuLogoProps) {
  if (variant === "icon") {
    return <ShikharSetuMark size={size} className={className} />;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <ShikharSetuMark size={size} />
      <span className="flex flex-col leading-none">
        <span className="font-serif text-lg font-bold tracking-tight sm:text-xl">
          <span className="text-zinc-900 dark:text-zinc-50">Shikhar</span>
          <span className="text-amber-600 dark:text-amber-400">Setu</span>
        </span>
        {showHindi && (
          <span className="mt-0.5 text-[11px] font-medium tracking-wide text-stone-500 dark:text-zinc-400">
            शिखरसेतु
          </span>
        )}
      </span>
    </span>
  );
}
