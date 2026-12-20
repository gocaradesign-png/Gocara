import type { Metadata } from "next";
import Link from "next/link";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import "./launch.css";

export const metadata: Metadata = {
  title: "Launch",
  description: "Welcome to Gocara — a new beginning, built with patience, design, and a lot of love.",
};

export default function LaunchPage() {
  return (
    <main className="gc-launch-root">
      <div className="gc-launch-glow" aria-hidden="true" />

      <section className="gc-launch-card" aria-labelledby="launch-heading">
        <div className="gc-launch-logo-wrap">
          <GocaraLogo variant="compact" size={32} idSuffix="launch-page" />
        </div>

        <p className="gc-launch-eyebrow">
          <span className="gc-launch-eyebrow-dot" aria-hidden="true" />
          Built with love
        </p>

        <h1 id="launch-heading" className="gc-launch-heading">
          Welcome to Gocara
        </h1>

        <p className="gc-launch-copy">
          A new beginning, built with patience, design, and a lot of love.
        </p>

        <p className="gc-launch-dedication">
          For Amma ❤️
        </p>

        <Link
          href="/home"
          className="gc-launch-cta"
          data-testid="launch-gocara-cta"
        >
          <span>Launch Gocara</span>
          <span className="gc-launch-cta-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </section>
    </main>
  );
}
