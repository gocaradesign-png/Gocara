"use client";

import React, { useEffect } from "react";
import { AuthCard } from "./auth-card";

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "signin" | "signup";
  redirectTo?: string;
}

export function AuthModal({
  isOpen,
  onClose,
  initialMode = "signin",
  redirectTo,
}: AuthModalProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="auth-modal-backdrop"
      role="presentation"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        background: "rgba(17, 22, 34, 0.45)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        overflowY: "auto",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Authentication modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "100%",
          maxWidth: "460px",
          margin: "auto",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            zIndex: 10,
            width: "32px",
            height: "32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "50%",
            border: "1px solid #e6e3da",
            background: "#f7f5ed",
            color: "#111622",
            fontSize: "16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          ✕
        </button>

        <AuthCard
          initialMode={initialMode}
          onSuccess={onClose}
          redirectTo={redirectTo}
        />
      </div>
    </div>
  );
}
