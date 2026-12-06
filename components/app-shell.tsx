"use client";

import { type ReactNode, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/client";
import { AuthModal } from "./auth/auth-modal";
import { AuthCard } from "./auth/auth-card";
import { SupportContactModal } from "./support-contact-modal";
import { GocaraLogo } from "./brand/gocara-logo";
import { BetaFeedbackModal } from "./beta/beta-feedback-modal";
import { EARLY_ACCESS_LABEL, EARLY_ACCESS_SUBTITLE } from "@/lib/beta/early-access";
import type { BetaFeedbackType } from "@/lib/db/schema";

const navigation = [
  { label: "Home", icon: "⌂", href: "/" },
  { label: "Dashboard", icon: "◈", href: "/home" },
  { label: "Projects", icon: "▦", href: "/projects" },
  { label: "Guide", icon: "✦", href: "/guide" },
  { label: "About", icon: "ⓘ", href: "/about" },
  { label: "Contact", icon: "✉", href: "/contact" },
];

export function AppShell({
  children,
  currentPage = "Home",
  requireAuth = false,
  projectId,
  workflowStep,
}: {
  children: ReactNode;
  currentPage?: "Home" | "Projects" | "Guide" | "About" | "Contact" | string;
  requireAuth?: boolean;
  projectId?: string;
  workflowStep?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, signOut, isLoading } = useSession();
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackPrefill, setFeedbackPrefill] = useState<{
    type?: BetaFeedbackType;
    rating?: number;
    workflowStep?: string;
    projectId?: string;
  }>({});
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOpenFeedback(event: Event) {
      const custom = event as CustomEvent<{
        type?: BetaFeedbackType;
        rating?: number;
        workflowStep?: string;
        projectId?: string;
      }>;
      setFeedbackPrefill(custom.detail ?? {});
      setIsFeedbackOpen(true);
    }
    window.addEventListener("gocara:open-feedback", handleOpenFeedback);
    return () => window.removeEventListener("gocara:open-feedback", handleOpenFeedback);
  }, []);

  const isAuthenticatedUser = Boolean(user && !user.isGuest);

  useEffect(() => {
    if (requireAuth && !isLoading && !isAuthenticatedUser) {
      const target = pathname || "/home";
      router.replace(`/login?redirect=${encodeURIComponent(target)}`);
    }
  }, [requireAuth, isLoading, isAuthenticatedUser, pathname, router]);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownOpen]);

  function openSignIn() {
    setAuthMode("signin");
    setIsAuthOpen(true);
    setDropdownOpen(false);
  }

  function openSignUp() {
    setAuthMode("signup");
    setIsAuthOpen(true);
    setDropdownOpen(false);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Gocara navigation">
        <Link className="brand" href="/" aria-label="Gocara home" style={{ textDecoration: "none" }}>
          <GocaraLogo variant="full" size={28} inverted idSuffix="sidebar-brand" />
        </Link>
        <div className="workspace-switcher">
          <span className="workspace-avatar">
            {isAuthenticatedUser && user ? user.name.charAt(0).toUpperCase() : "G"}
          </span>
          <span className="workspace-details">
            <strong>{isAuthenticatedUser && user ? `${user.name}'s Space` : "Gocara Workspace"}</strong>
            <small>{isAuthenticatedUser && user ? user.email : "Sign in to save projects"}</small>
          </span>
        </div>
        <nav className="main-nav">
          <p className="nav-label">WORKSPACE</p>
          {navigation.map((item) => (
            <Link
              className={`nav-link${item.label === currentPage ? " nav-link-active" : ""}`}
              href={item.href}
              key={item.label}
              aria-current={item.label === currentPage ? "page" : undefined}
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.label}
            </Link>
          ))}
          <p className="nav-label nav-label-second">COMING SOON</p>
          <span className="nav-link nav-link-muted">
            <span aria-hidden="true">⌘</span> Integrations
          </span>
        </nav>
        <div style={{ padding: "0 6px 12px" }}>
          <button
            type="button"
            onClick={() => setIsSupportOpen(true)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderRadius: "10px",
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              color: "#111622",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
              transition: "background 0.15s ease, border-color 0.15s ease",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ color: "#166534", fontSize: "10px" }}>●</span> Need Help?
            </span>
            <span style={{ fontSize: "13px", color: "#657082" }}>Support ↗</span>
          </button>
          <button
            type="button"
            className="beta-sidebar-feedback-btn"
            data-testid="open-feedback-btn"
            onClick={() => {
              setFeedbackPrefill({});
              setIsFeedbackOpen(true);
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span aria-hidden="true">✦</span> Give Feedback
            </span>
            <span className="early-access-pill early-access-pill-xs">Beta</span>
          </button>
        </div>
        <div className="sidebar-footer">
          {isAuthenticatedUser && user ? (
            <button
              type="button"
              className="account-button"
              onClick={() => setDropdownOpen((v) => !v)}
              style={{ width: "100%", borderRadius: 8 }}
            >
              <span className="account-avatar">
                {user.name.charAt(0).toUpperCase()}
              </span>
              <span>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="account-button"
              onClick={openSignIn}
              style={{ width: "100%", borderRadius: 8 }}
            >
              <span className="account-avatar">→</span>
              <span>
                <strong>Sign In</strong>
                <small>Account required</small>
              </span>
            </button>
          )}
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <p style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "15px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <GocaraLogo variant="icon-only" size={20} inverted idSuffix="topbar" />
              <span>Workspace</span>
            </span>
            <span aria-hidden="true" style={{ opacity: 0.5 }}>/</span>
            <strong>{currentPage}</strong>
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span
              className="early-access-pill"
              data-testid="early-access-badge"
              title={EARLY_ACCESS_SUBTITLE}
            >
              {EARLY_ACCESS_LABEL}
            </span>
            <span className="topbar-message">{EARLY_ACCESS_SUBTITLE}</span>
            <button
              type="button"
              className="beta-topbar-feedback-btn"
              onClick={() => {
                setFeedbackPrefill({});
                setIsFeedbackOpen(true);
              }}
            >
              Give Feedback
            </button>

            {!isLoading && (
              isAuthenticatedUser && user ? (
                <div ref={dropdownRef} style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={() => setDropdownOpen((v) => !v)}
                    className="account-button"
                    style={{
                      padding: "6px 12px",
                      borderRadius: 10,
                      border: "1px solid #e6e3da",
                      background: "#ffffff",
                      color: "#111622",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      boxShadow: "0 1px 3px rgba(17, 22, 34, 0.04)",
                    }}
                    aria-expanded={dropdownOpen}
                    aria-haspopup="true"
                  >
                    <span
                      className="account-avatar"
                      style={{ width: 28, height: 28, fontSize: 13, borderRadius: 8 }}
                    >
                      {user.name.charAt(0).toUpperCase()}
                    </span>
                    <span style={{ textAlign: "left", display: "flex", flexDirection: "column" }}>
                      <strong style={{ fontSize: 13, lineHeight: 1.2, color: "#111622" }}>{user.name}</strong>
                      <small style={{ fontSize: 12, color: "#657082", lineHeight: 1.1 }}>
                        {user.email}
                      </small>
                    </span>
                    <span style={{ fontSize: 12, color: "#657082", marginLeft: 2 }}>▾</span>
                  </button>

                  {dropdownOpen && (
                    <div
                      style={{
                        position: "absolute",
                        right: 0,
                        top: "calc(100% + 8px)",
                        width: 240,
                        background: "#ffffff",
                        border: "1px solid #e6e3da",
                        borderRadius: 12,
                        boxShadow: "0 16px 36px rgba(17, 22, 34, 0.12)",
                        padding: 8,
                        zIndex: 40,
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <div style={{ padding: "8px 10px", borderBottom: "1px solid #e6e3da", marginBottom: 4 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, color: "#111622" }}>{user.name}</div>
                        <div style={{ color: "#657082", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis" }}>
                          {user.email}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          setDropdownOpen(false);
                          await signOut();
                          if (requireAuth) {
                            router.push("/");
                          }
                        }}
                        style={{
                          textAlign: "left",
                          background: "none",
                          border: "none",
                          padding: "8px 10px",
                          fontSize: 14,
                          borderRadius: 6,
                          cursor: "pointer",
                          color: "#b91c1c",
                          fontWeight: 600,
                        }}
                      >
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={openSignIn}
                    className="button button-secondary"
                    style={{ height: 38, fontSize: 14, padding: "0 14px" }}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={openSignUp}
                    className="button button-primary"
                    style={{ height: 38, fontSize: 14, padding: "0 14px" }}
                  >
                    Sign Up
                  </button>
                </div>
              )
            )}
          </div>
        </header>
        {requireAuth && (!isAuthenticatedUser || isLoading) ? (
          <main style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 24px" }}>
            {isLoading ? (
              <p style={{ fontSize: "15px", color: "#3c4453" }}>Verifying Gocara session...</p>
            ) : (
              <AuthCard initialMode="signin" redirectTo={pathname || "/home"} />
            )}
          </main>
        ) : (
          children
        )}
      </div>

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        initialMode={authMode}
      />

      <SupportContactModal
        isOpen={isSupportOpen}
        onClose={() => setIsSupportOpen(false)}
      />

      <BetaFeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        initialType={feedbackPrefill.type}
        initialRating={feedbackPrefill.rating}
        route={pathname || "/"}
        workflowStep={feedbackPrefill.workflowStep ?? workflowStep}
        projectId={feedbackPrefill.projectId ?? projectId}
      />
    </div>
  );
}
