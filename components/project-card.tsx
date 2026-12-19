"use client";

import Link from "next/link";
import { useState, useRef, useEffect, type MouseEvent } from "react";
import type { Project } from "@/lib/domain";
import { GlobeIcon, LayersIcon } from "@/components/ui/icons";

interface ProjectCardProps {
  project: Project;
  onDuplicate?: (projectId: string) => void;
  onArchive?: (projectId: string) => void;
  onDelete?: (projectId: string) => void;
}

export function ProjectCard({ project, onDuplicate, onArchive, onDelete }: ProjectCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: globalThis.MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  function handleMenuToggle(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen((v) => !v);
  }

  function handleDuplicate(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(false);
    onDuplicate?.(project.id);
  }

  function handleArchive(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(false);
    onArchive?.(project.id);
  }

  function handleDelete(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(false);
    onDelete?.(project.id);
  }

  const isArchived = project.status === "Archived";

  return (
    <Link className="project-card" href={`/projects/${project.id}`}>
      <div className={`project-preview project-preview-${project.tone}`} aria-hidden="true">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 500, color: "#3c4453" }}>
          {project.type === "MOBILE APP" ? <LayersIcon size={14} /> : <GlobeIcon size={14} />}
          <span>{project.type === "MOBILE APP" ? "Mobile app" : "Website"}</span>
        </span>
        <small style={{ fontFamily: "var(--gc-font-mono)", fontSize: 12, color: "#657082" }}>
          {project.status}
        </small>
      </div>

      <div className="project-details">
        <div className="project-title-row" style={{ position: "relative" }}>
          <span className={`project-initial project-initial-${project.tone}`}>{project.initial}</span>
          <h3 style={{ textDecoration: isArchived ? "line-through" : "none" }}>{project.name}</h3>

          <div ref={menuRef} style={{ marginLeft: "auto" }}>
            <button
              type="button"
              className="project-menu"
              aria-label={`Actions for ${project.name}`}
              aria-expanded={menuOpen}
              aria-haspopup="true"
              onClick={handleMenuToggle}
              style={{
                background: "none",
                border: "none",
                color: "#657082",
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: 4,
                fontSize: 16,
                lineHeight: 1,
              }}
            >
              ···
            </button>

            {menuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "100%",
                  background: "#ffffff",
                  border: "1px solid #e6e3da",
                  borderRadius: 10,
                  boxShadow: "0 12px 32px rgba(17, 22, 34, 0.12)",
                  padding: 6,
                  zIndex: 30,
                  width: 150,
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <button
                  type="button"
                  onClick={handleDuplicate}
                  style={{
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    padding: "8px 10px",
                    fontSize: 14,
                    borderRadius: 6,
                    cursor: "pointer",
                    color: "#111622",
                  }}
                >
                  Duplicate
                </button>

                <button
                  type="button"
                  onClick={handleArchive}
                  style={{
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    padding: "8px 10px",
                    fontSize: 14,
                    borderRadius: 6,
                    cursor: "pointer",
                    color: "#111622",
                  }}
                >
                  {isArchived ? "Unarchive" : "Archive"}
                </button>

                <button
                  type="button"
                  onClick={handleDelete}
                  style={{
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    padding: "8px 10px",
                    fontSize: 14,
                    borderRadius: 6,
                    cursor: "pointer",
                    color: "#b91c1c",
                  }}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="project-meta">
          <span>
            <i
              className={`status-dot${
                project.status === "Draft" ? " status-draft" : isArchived ? " status-archived" : ""
              }`}
            />
            {project.status}
          </span>
          <time>{project.updated}</time>
        </div>
      </div>
    </Link>
  );
}
