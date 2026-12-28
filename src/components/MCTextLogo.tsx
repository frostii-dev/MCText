import React from 'react';

interface MCTextLogoProps {
  className?: string;
}

/**
 * Reusable geometric brand mark matching `public/icon.svg` and `public/favicon.svg`.
 * Renders crisp dark-charcoal/lime-green braces framing a text conversion mark.
 */
export function MCTextLogo({ className = 'h-7 w-7' }: MCTextLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect x="0" y="0" width="64" height="64" rx="14" fill="#111114" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="12"
        fill="none"
        stroke="#a3e635"
        strokeOpacity="0.34"
        strokeWidth="2"
      />
      <path
        d="M21 15 H17 V27 L12 32 L17 37 V49 H21"
        fill="none"
        stroke="#a3e635"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M43 15 H47 V27 L52 32 L47 37 V49 H43"
        fill="none"
        stroke="#a3e635"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="24" y="19" width="16" height="5.5" rx="2.75" fill="#f4f4f5" />
      <path
        d="M32 28 V35.5 M28.5 32.5 L32 36 L35.5 32.5"
        fill="none"
        stroke="#bef264"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="24" y="39.5" width="9" height="5.5" rx="2.75" fill="#a3e635" />
      <rect x="35" y="39.5" width="5" height="5.5" rx="2.5" fill="#a3e635" />
    </svg>
  );
}
