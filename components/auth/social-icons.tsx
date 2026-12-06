"use client";

import React from "react";

export interface IconProps {
  size?: number;
  className?: string;
  color?: string;
}

/**
 * Official Google 4-color 'G' SVG logo.
 */
export function GoogleIcon({ size = 20, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Google logo"
      role="img"
    >
      <path
        d="M23.49 12.275c0-.851-.076-1.67-.218-2.455H12v4.643h6.44c-.277 1.493-1.122 2.758-2.39 3.608v3h3.87c2.264-2.085 3.57-5.155 3.57-8.796z"
        fill="#4285F4"
      />
      <path
        d="M12 24c3.24 0 5.956-1.074 7.941-2.909l-3.87-3c-1.075.72-2.45 1.145-4.071 1.145-3.13 0-5.78-2.113-6.728-4.96H1.236v3.098C3.257 21.341 7.337 24 12 24z"
        fill="#34A853"
      />
      <path
        d="M5.272 14.276A7.18 7.18 0 0 1 4.9 12c0-.792.136-1.56.372-2.276V6.626H1.236A11.97 11.97 0 0 0 0 12c0 1.93.46 3.75 1.236 5.374l4.036-3.098z"
        fill="#FBBC05"
      />
      <path
        d="M12 4.764c1.762 0 3.344.606 4.588 1.796l3.441-3.44C17.95 1.258 15.234 0 12 0 7.337 0 3.257 2.659 1.236 6.626l4.036 3.098c.948-2.847 3.598-4.96 6.728-4.96z"
        fill="#EA4335"
      />
    </svg>
  );
}

/**
 * Official Figma multi-colored 5-block SVG logo.
 */
export function FigmaIcon({ size = 20, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Figma logo"
      role="img"
    >
      <path
        d="M8 24C10.2091 24 12 22.2091 12 20V16H8C5.79086 16 4 17.7909 4 20C4 22.2091 5.79086 24 8 24Z"
        fill="#0ACF83"
      />
      <path
        d="M4 12C4 9.79086 5.79086 8 8 8H12V16H8C5.79086 16 4 14.2091 4 12Z"
        fill="#A259FF"
      />
      <path
        d="M4 4C4 1.79086 5.79086 0 8 0H12V8H8C5.79086 8 4 6.20914 4 4Z"
        fill="#F24E1E"
      />
      <path
        d="M12 0H16C18.2091 0 20 1.79086 20 4C20 6.20914 18.2091 8 16 8H12V0Z"
        fill="#FF7262"
      />
      <circle cx="16" cy="12" r="4" fill="#1ABCFE" />
    </svg>
  );
}

/**
 * Official GitHub Octocat SVG silhouette.
 */
export function GitHubIcon({ size = 20, className = "", color = "#ffffff" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="GitHub logo"
      role="img"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

/**
 * Official Apple SVG silhouette.
 */
export function AppleIcon({ size = 20, className = "", color = "#ffffff" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Apple logo"
      role="img"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 0.92-2.87-.93.04-2.07.62-2.73 1.39-.58.67-.99 1.74-.86 2.78 1.04.08 2.11-.55 2.67-1.3" />
    </svg>
  );
}

/**
 * Official X (Twitter) '𝕏' SVG mark.
 */
export function XIcon({ size = 20, className = "", color = "#ffffff" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="X (Twitter) logo"
      role="img"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/**
 * Toggle Password Visibility: Eye Open.
 */
export function EyeIcon({ size = 18, className = "", color = "currentColor" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/**
 * Toggle Password Visibility: Eye Off / Slashed.
 */
export function EyeOffIcon({ size = 18, className = "", color = "currentColor" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}
