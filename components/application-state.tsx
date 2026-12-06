import type { ReactNode } from "react";

type ApplicationStateProps = { tone: "empty" | "error" | "unavailable" | "loading"; title: string; description?: string; action?: ReactNode };

const symbols: Record<ApplicationStateProps["tone"], string> = { empty: "◇", error: "!", unavailable: "·", loading: "…" };

export function ApplicationState({ tone, title, description, action }: ApplicationStateProps) {
  return <section className={`application-state application-state-${tone}`} aria-live={tone === "loading" ? "polite" : undefined}><span aria-hidden="true">{symbols[tone]}</span><h2>{title}</h2>{description && <p>{description}</p>}{action}</section>;
}
