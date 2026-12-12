import React from "react";

export interface IconProps {
  size?: number;
  className?: string;
}

const baseSvgProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  className,
  style: { flexShrink: 0, display: "block" },
});

export function HomeIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V20a1 1 0 0 0 1 1H10v-5h4v5h3.5a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

export function DashboardIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function ProjectsIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z" />
    </svg>
  );
}

export function GuideIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M4.5 5.5A2 2 0 0 1 6.5 3.5H19.5v16H6.5a2 2 0 0 0-2 2v-16Z" />
      <path d="M4.5 19.5A2 2 0 0 1 6.5 17.5H19.5" />
      <path d="M9 8.5h6.5" />
      <path d="M9 12h4.5" />
    </svg>
  );
}

export function AboutIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function ContactIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4.5 7 7.5 5.5L19.5 7" />
    </svg>
  );
}

export function HelpIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.2a2.5 2.5 0 0 1 4.9.8c0 1.6-2.4 2.1-2.4 3.5" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function FeedbackIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 3.5v-3.5h-0a2 2 0 0 1-2-2v-8Z" />
    </svg>
  );
}

export function SearchIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

export function PlusIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function CloseIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="m5 12.5 4.5 4.5 9.5-10" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function ArrowUpRightIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

export function WarningIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M12 4 3 19.5h18L12 4Z" />
      <path d="M12 10v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function SyncIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
      <path d="M4 20v-4.5h4.5" />
    </svg>
  );
}

export function ShieldIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M12 3.5 5 6.5v5.2c0 4.5 3 8.1 7 9.3 4-1.2 7-4.8 7-9.3V6.5l-7-3Z" />
    </svg>
  );
}

export function CodeIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="m8.5 8-4 4 4 4" />
      <path d="m15.5 8 4 4-4 4" />
      <path d="m13.5 5-3 14" />
    </svg>
  );
}

export function ImageIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="9.5" r="1.5" />
      <path d="m20.5 15.5-4.5-4.5L6.5 19.5" />
    </svg>
  );
}

export function GlobeIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5a13 13 0 0 1 0 17" />
      <path d="M12 3.5a13 13 0 0 0 0 17" />
    </svg>
  );
}

export function LayersIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="m12 4 8.5 4.5L12 13 3.5 8.5 12 4Z" />
      <path d="m3.5 12.5 8.5 4.5 8.5-4.5" />
      <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
    </svg>
  );
}

export function SlidersIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M4 7h16" />
      <path d="M4 17h16" />
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="17" r="2" />
    </svg>
  );
}

export function ThumbsUpIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M7 10.5V20H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1H7Z" />
      <path d="M7 10.5 10.5 4a2 2 0 0 1 2.8 1.9L12.7 10h5.6a2 2 0 0 1 1.9 2.5l-1.3 5.5a2 2 0 0 1-1.9 1.5H7" />
    </svg>
  );
}

export function ThumbsDownIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M7 13.5V4H4.5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1H7Z" />
      <path d="M7 13.5 10.5 20a2 2 0 0 0 2.8-1.9L12.7 14h5.6a2 2 0 0 0 1.9-2.5l-1.3-5.5a2 2 0 0 0-1.9-1.5H7" />
    </svg>
  );
}

export function MailOpenIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <path d="M3.5 9.5 12 4l8.5 5.5v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V9.5Z" />
      <path d="m3.5 10 8.5 5 8.5-5" />
    </svg>
  );
}

export function EmptyStateIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseSvgProps(size, className)}>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M9 12h6" />
    </svg>
  );
}
