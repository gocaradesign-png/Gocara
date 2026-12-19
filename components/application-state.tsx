import type { ReactNode } from "react";
import {
  AboutIcon,
  EmptyStateIcon,
  SyncIcon,
  WarningIcon,
} from "@/components/ui/icons";

type ApplicationStateProps = {
  tone: "empty" | "error" | "unavailable" | "loading";
  title: string;
  description?: string;
  action?: ReactNode;
};

const toneIcons = {
  empty: EmptyStateIcon,
  error: WarningIcon,
  unavailable: AboutIcon,
  loading: SyncIcon,
};

export function ApplicationState({ tone, title, description, action }: ApplicationStateProps) {
  const Icon = toneIcons[tone];
  return (
    <section
      className={`application-state application-state-${tone}`}
      aria-live={tone === "loading" ? "polite" : undefined}
    >
      <span aria-hidden="true">
        <Icon size={18} />
      </span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </section>
  );
}
