"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GocaraLogo } from "@/components/brand/gocara-logo";

type LaunchPhase = "idle" | "countdown" | "live";

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
  tilt: number;
}

const CONFETTI_COLORS = [
  "#10b981",
  "#4d7c0f",
  "#84cc16",
  "#2563eb",
  "#7c3aed",
  "#d97706",
  "#111622",
];

export function LaunchExperience() {
  const router = useRouter();
  const [phase, setPhase] = useState<LaunchPhase>("idle");
  const [countdown, setCountdown] = useState<3 | 2 | 1>(3);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const phaseRef = useRef<LaunchPhase>("idle");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);

  const clearScheduledWork = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const launchConfettiBurst = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = height * 0.46;
    const particles: ConfettiParticle[] = Array.from({ length: 96 }, (_, idx) => {
      const spreadAngle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
      const speed = 5.5 + Math.random() * 9.5;
      return {
        x: originX + (Math.random() - 0.5) * 40,
        y: originY + (Math.random() - 0.5) * 20,
        vx: Math.cos(spreadAngle) * speed,
        vy: Math.sin(spreadAngle) * speed - Math.random() * 2.5,
        size: 6 + Math.random() * 6,
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length]!,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.24,
        opacity: 1,
        tilt: Math.random() * 0.8 + 0.4,
      };
    });

    const startedAt = performance.now();
    const renderFrame = (now: number) => {
      const elapsed = now - startedAt;
      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;
      for (const p of particles) {
        p.vy += 0.22; // gentle gravity
        p.vx *= 0.988; // subtle air drag
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        if (elapsed > 850) {
          p.opacity = Math.max(0, 1 - (elapsed - 850) / 700);
        }

        if (p.opacity > 0.01 && p.y < height + 40) {
          aliveCount += 1;
          ctx.save();
          ctx.globalAlpha = p.opacity;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, (-p.size * p.tilt) / 2, p.size, p.size * p.tilt);
          ctx.restore();
        }
      }

      if (aliveCount > 0 && elapsed < 1700) {
        rafRef.current = window.requestAnimationFrame(renderFrame);
      } else {
        ctx.clearRect(0, 0, width, height);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(renderFrame);
  }, []);

  const triggerLaunch = useCallback(() => {
    if (phaseRef.current !== "idle") {
      return;
    }

    phaseRef.current = "countdown";
    setPhase("countdown");
    setCountdown(3);

    const t1 = window.setTimeout(() => {
      setCountdown(2);
    }, 900);

    const t2 = window.setTimeout(() => {
      setCountdown(1);
    }, 1800);

    const t3 = window.setTimeout(() => {
      phaseRef.current = "live";
      setPhase("live");
      launchConfettiBurst();

      const tFade = window.setTimeout(() => {
        setIsRedirecting(true);
      }, 1250);

      const tRedirect = window.setTimeout(() => {
        router.push("/");
      }, 1500);

      timersRef.current.push(tFade, tRedirect);
    }, 2700);

    timersRef.current.push(t1, t2, t3);
  }, [launchConfettiBurst, router]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      if (phaseRef.current !== "idle") {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      triggerLaunch();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [triggerLaunch]);

  useEffect(() => {
    return () => {
      clearScheduledWork();
    };
  }, [clearScheduledWork]);

  return (
    <main className={`gc-launch-root${isRedirecting ? " gc-launch-root-exit" : ""}`}>
      <div className="gc-launch-glow" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className="gc-launch-confetti"
        data-testid="launch-confetti-canvas"
        aria-hidden="true"
      />

      <section
        className="gc-launch-stage"
        aria-labelledby={phase === "idle" ? "launch-heading" : undefined}
      >
        <header className="gc-launch-brand">
          <div className="gc-launch-logo-wrap">
            <GocaraLogo variant="compact" size={34} idSuffix="launch-page" />
          </div>
          <p className="gc-launch-tagline">UI/UX Audit &amp; Code Engine</p>
        </header>

        {phase === "idle" && (
          <div className="gc-launch-panel" data-testid="launch-idle-state">
            <h1 id="launch-heading" className="gc-launch-heading">
              Ready to Launch Gocara
            </h1>

            <p className="gc-launch-instruction">
              Press <kbd className="gc-launch-kbd">Enter</kbd> to go live
            </p>

            <button
              type="button"
              onClick={triggerLaunch}
              className="gc-launch-cta"
              data-testid="launch-gocara-cta"
            >
              <span>Launch Gocara</span>
              <span className="gc-launch-cta-enter" aria-hidden="true">
                ↵
              </span>
            </button>
          </div>
        )}

        {phase === "countdown" && (
          <div
            className="gc-launch-panel"
            data-testid="launch-countdown-state"
            role="status"
            aria-live="assertive"
          >
            <div className="gc-launch-countdown-ring">
              <span key={countdown} className="gc-launch-countdown-num" data-testid="launch-countdown-value">
                {countdown}
              </span>
            </div>
            <p className="gc-launch-substatus">Preparing live workspace…</p>
          </div>
        )}

        {phase === "live" && (
          <div
            className="gc-launch-panel gc-launch-live-panel"
            data-testid="launch-live-state"
            role="status"
            aria-live="polite"
          >
            <span className="gc-launch-live-badge">
              <span className="gc-launch-live-dot" aria-hidden="true" />
              Live
            </span>
            <h1 className="gc-launch-live-heading">Gocara is Live!</h1>
            <p className="gc-launch-substatus">Opening Gocara…</p>
          </div>
        )}
      </section>
    </main>
  );
}
