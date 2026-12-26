import React from "react";

export function SiteOpsLogo({
  size = 28,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 36"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="so-pulse-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="9"
        fill="#0a0a0a"
        stroke="#2a2a2a"
        strokeWidth="1.5"
      />
      {/* Top window / control bar */}
      <line
        x1="9"
        y1="11.5"
        x2="21.5"
        y2="11.5"
        stroke="#f5f5f5"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.9"
      />
      {/* Live status node */}
      <circle cx="26.5" cy="11.5" r="2.3" fill="#10b981" />
      {/* Uptime pulse waveform */}
      <path
        d="M8.5 21H12.5L15.2 15.8L19.4 25.5L22.5 18.8L24.2 21H27.5"
        fill="none"
        stroke="url(#so-pulse-grad)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
