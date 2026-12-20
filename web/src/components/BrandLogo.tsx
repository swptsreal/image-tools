import { useId } from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Biểu tượng Image Tools: khung Layer chồng lớp + góc ngắm Crop. */
export function BrandMark({ size = 34, className }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `it-bg-${uid}`;
  const glowId = `it-glow-${uid}`;
  const frontId = `it-front-${uid}`;
  const overlapId = `it-overlap-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3f7cff" />
          <stop offset="52%" stopColor="#697bff" />
          <stop offset="100%" stopColor="#9b72ff" />
        </linearGradient>
        <radialGradient id={glowId} cx="18%" cy="14%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={frontId} x1="15" y1="23" x2="41" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e5ecff" />
        </linearGradient>
        <linearGradient id={overlapId} x1="25" y1="23" x2="41" y2="39" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5b8cff" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#8b6cff" stopOpacity="0.48" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="15" fill={`url(#${bgId})`} />
      <rect width="64" height="64" rx="15" fill={`url(#${glowId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="14.25"
        stroke="#ffffff"
        strokeOpacity="0.24"
        strokeWidth="1.5"
      />

      <path
        d="M11.5 23.5V16C11.5 13.5147 13.5147 11.5 16 11.5H23.5"
        stroke="#ffffff"
        strokeOpacity="0.92"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52.5 40.5V48C52.5 50.4853 50.4853 52.5 48 52.5H40.5"
        stroke="#ffffff"
        strokeOpacity="0.92"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <rect
        x="25"
        y="14"
        width="25"
        height="25"
        rx="6"
        fill="#ffffff"
        fillOpacity="0.24"
        stroke="#ffffff"
        strokeOpacity="0.52"
        strokeWidth="1.6"
      />
      <rect x="14" y="25" width="25" height="25" rx="6" fill={`url(#${frontId})`} />
      <path
        d="M25 25H33C36.3137 25 39 27.6863 39 31V39H31C27.6863 39 25 36.3137 25 33V25Z"
        fill={`url(#${overlapId})`}
      />
    </svg>
  );
}

interface BrandLockupProps {
  markSize?: number;
  subtitle?: string;
  className?: string;
}

export function BrandLockup({ markSize = 26, subtitle, className }: BrandLockupProps) {
  return (
    <span className={`brand-lockup${className ? ` ${className}` : ""}`}>
      <BrandMark size={markSize} />
      <span className="brand-lockup-text">
        <span className="brand-lockup-name">Image Tools</span>
        {subtitle && <span className="brand-lockup-sub">{subtitle}</span>}
      </span>
    </span>
  );
}
