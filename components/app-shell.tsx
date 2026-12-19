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
import {
  AboutIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ContactIcon,
  DashboardIcon,
  FeedbackIcon,
  GuideIcon,
  HelpIcon,
  HomeIcon,
  ProjectsIcon,
} from "./ui/icons";

const navigation = [
  { label: "Home", Icon: HomeIcon, href: "/" },
  { label: "Dashboard", Icon: DashboardIcon, href: "/home" },
  { label: "Projects", Icon: ProjectsIcon, href: "/projects" },
  { label: "Guide", Icon: GuideIcon, href: "/guide" },
  { label: "About", Icon: AboutIcon, href: "/about" },
  { label: "Contact", Icon: ContactIcon, href: "/contact" },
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
        <nav className="main-nav">
          <p className="nav-label">Workspace</p>
          {navigation.map(({ label, Icon, href }) => (
            <Link
              className={`nav-link${label === currentPage ? " nav-link-active" : ""}`}
              href={href}
              key={label}
              aria-current={label === currentPage ? "page" : undefined}
            >
              <Icon size={16} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="beta-sidebar-actions" style={{ marginTop: "auto" }}>
          <button
            type="button"
            className="beta-sidebar-feedback-btn"
            onClick={() => setIsSupportOpen(true)}
            style={{ background: "#f7f5ed" }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <HelpIcon size={16} />
              <span>Support</span>
            </span>
            <ArrowUpRightIcon size={14} />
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
            <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <FeedbackIcon size={16} />
              <span>Give feedback</span>
            </span>
          </button>
        </div>
        <div className="sidebar-footer" style={{ marginTop: 0, paddingTop: 8, borderTop: "1px solid #e6e3da" }}>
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
              <span className="account-avatar">
                <ArrowRightIcon size={14} />
              </span>
              <span>
                <strong>Sign in</strong>
                <small>Account required</small>
              </span>
            </button>
          )}
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <p style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#657082" }}>
              <GocaraLogo variant="icon-only" size={20} inverted idSuffix="topbar" />
              <span>Workspace</span>
            </span>
            <span aria-hidden="true" style={{ color: "#d5d1c5" }}>/</span>
            <strong>{currentPage}</strong>
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span
              className="early-access-pill"
              data-testid="early-access-badge"
              title={EARLY_ACCESS_SUBTITLE}
            >
              {EARLY_ACCESS_LABEL}
            </span>
            <span className="topbar-message">{EARLY_ACCESS_SUBTITLE}</span>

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
