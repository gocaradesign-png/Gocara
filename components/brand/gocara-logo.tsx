"use client";

import React from "react";
import Image from "next/image";
import {
  GOCARA_BRAND_NAME,
  GOCARA_BRAND_NAME_UPPER,
  GOCARA_SUBTITLE,
  GOCARA_LOGO_DARK_WORDMARK_DATA_URI,
  GOCARA_SYMBOL_DATA_URI,
  GOCARA_SYMBOL_SVG_STRING,
  GOCARA_APERTURE_SVG_STRING,
} from "@/lib/brand/brand-constants";

export {
  GOCARA_BRAND_NAME,
  GOCARA_BRAND_NAME_UPPER,
  GOCARA_SUBTITLE,
  GOCARA_SYMBOL_SVG_STRING,
  GOCARA_APERTURE_SVG_STRING,
};

export interface GocaraLogoProps {
  variant?: "full" | "compact" | "icon-only" | "monochrome";
  size?: "sm" | "md" | "lg" | number;
  casing?: "TitleCase" | "UPPERCASE";
  monochrome?: boolean;
  inverted?: boolean;
  className?: string;
  idSuffix?: string;
}

export interface GocaraIconProps {
  size?: number;
  monochrome?: boolean;
  inverted?: boolean;
  className?: string;
  idSuffix?: string;
}

function resolveIconSize(size: "sm" | "md" | "lg" | number): number {
  if (typeof size === "number") return size;
  if (size === "sm") return 24;
  if (size === "lg") return 40;
  return 32;
}

/**
 * Gocara Brand Icon:
 * Uses the exact approved folded-ribbon geometric symbol asset.
 * Preserves gradient colors (Lime/Green -> Electric Blue -> Violet), proportions, and curvature.
 */
export function GocaraIcon({
  size = 32,
  className = "",
}: GocaraIconProps) {
  // Exact symbol aspect ratio: 181w x 157h (~1.153)
  const symbolWidth = Math.round(size * (181 / 157));
  const symbolHeight = size;

  return (
    <span
      className={`gocara-icon-container ${className}`.trim()}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: `${size}px`,
        height: `${size}px`,
        lineHeight: 0,
        flexShrink: 0,
      }}
    >
      <Image
        src={GOCARA_SYMBOL_DATA_URI}
        alt="Gocara Symbol"
        width={symbolWidth}
        height={symbolHeight}
        unoptimized
        priority
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </span>
  );
}

/**
 * Gocara Brand Logo:
 * Uses the approved visual brand asset (folded-ribbon symbol + #111827 Gocara wordmark).
 * Proportions (656x157 ~4.178:1), gradient palette, and typography are 100% faithful to the approved identity.
 */
export function GocaraLogo({
  variant = "compact",
  size = "md",
  className = "",
}: GocaraLogoProps) {
  const pixelHeight = resolveIconSize(size);

  if (variant === "icon-only") {
    return <GocaraIcon size={pixelHeight} className={className} />;
  }

  // Exact logo lockup aspect ratio: 656w x 157h (~4.178)
  const logoWidth = Math.round(pixelHeight * (656 / 157));

  return (
    <span
      className={`gocara-logo-container ${className}`.trim()}
      style={{
        display: "inline-flex",
        flexDirection: variant === "full" ? "column" : "row",
        alignItems: variant === "full" ? "flex-start" : "center",
        textDecoration: "none",
        lineHeight: 1,
      }}
    >
      <Image
        src={GOCARA_LOGO_DARK_WORDMARK_DATA_URI}
        alt="Gocara"
        width={logoWidth}
        height={pixelHeight}
        unoptimized
        priority
        style={{
          height: `${pixelHeight}px`,
          width: `${logoWidth}px`,
          objectFit: "contain",
          display: "block",
        }}
      />
      {variant === "full" && (
        <span
          style={{
            fontSize: `${Math.max(10, Math.round(pixelHeight * 0.32))}px`,
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "#657082",
            marginTop: "4px",
            paddingLeft: "2px",
            fontFamily: "var(--font-sans, system-ui, -apple-system, sans-serif)",
          }}
        >
          {GOCARA_SUBTITLE}
        </span>
      )}
    </span>
  );
}
