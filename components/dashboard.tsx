"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import { DesignToCodeDialog } from "@/components/design-to-code-dialog";
import { ProjectCard } from "@/components/project-card";
import { ArrowRightIcon, PlusIcon } from "@/components/ui/icons";
import type { Project } from "@/lib/domain";
import { UX_AUDIT_EXPORT_FORMAT_OPTIONS } from "@/lib/workspace/ux-audit-export";

export function Dashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isDesignToCodeOpen, setIsDesignToCodeOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadProjects() {
      try {
        const res = await fetch("/api/projects", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.projects)) {
          setProjects(data.projects);
        }
      } catch {
        // Keep current list on network failure
      } finally {
        if (!cancelled) {
          setHasLoaded(true);
        }
      }
    }
    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDuplicate(projectId: string) {
    try {
      const res = await fetch(`/api/projects/${projectId}/duplicate`, { method: "POST" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.project) {
        setProjects((current) => [data.project, ...current]);
      }
    } catch {
      // Graceful fallback
    }
  }

  async function handleArchive(projectId: string) {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const newStatus = target.status === "Archived" ? "Draft" : "Archived";

    setProjects((current) =>
      current.map((p) => (p.id === projectId ? { ...p, status: newStatus } : p)),
    );

    try {
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch {
      // Rollback on network failure
      setProjects((current) =>
        current.map((p) => (p.id === projectId ? { ...p, status: target.status } : p)),
      );
    }
  }

  async function handleDelete(projectId: string) {
    const confirmed = window.confirm("Are you sure you want to delete this project?");
    if (!confirmed) return;

    setProjects((current) => current.filter((p) => p.id !== projectId));

    try {
      await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    } catch {
      // Fallback
    }
  }

  const activeProjects = projects.filter((p) => p.status !== "Archived");
  const recentProjects = activeProjects.slice(0, 3);

  return (
    <AppShell currentPage="Dashboard" requireAuth>
      <main className="workspace-content">
        <header className="page-header">
          <div>
            <p className="eyebrow">Workspace</p>
            <h1>Your workspace</h1>
            <p className="page-description">Choose a workflow to inspect a screen or convert a design directly to code</p>
          </div>
          {projects.length > 0 && (
            <button className="button button-primary" type="button" onClick={() => setIsCreating(true)}>
              <PlusIcon size={16} />
              <span>New project</span>
            </button>
          )}
        </header>

        <section className="dashboard-stats" aria-label="Workspace summary">
          <div>
            <span>Projects</span>
            <strong>{projects.length}</strong>
            <small>All workspaces</small>
          </div>
          <div>
            <span>In progress</span>
            <strong>{projects.filter((project) => project.status === "In progress").length}</strong>
            <small>Ready to continue</small>
          </div>
          <div>
            <span>Drafts</span>
            <strong>{projects.filter((project) => project.status === "Draft").length}</strong>
            <small>Still taking shape</small>
          </div>
        </section>

        {/* Two Equal-Width Workflow Cards above Recent projects */}
        <section
          aria-label="Choose Design Audit or Design to Code"
          data-testid="dashboard-workflow-hub"
          className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch"
          style={{ marginBottom: "32px" }}
        >
          <div
            data-testid="workflow-card-audit"
            style={{
              background: "#FDFCF9",
              border: "1px solid #E5E2D9",
              borderRadius: "16px",
              padding: "24px",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "24px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 700, color: "#0F172A", letterSpacing: "-0.01em" }}>
                  Design Audit
                </h2>
                <span
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 600,
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#B4F056",
                    color: "#0F172A",
                  }}
                >
                  Clone &amp; Fix Ready
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "#475569" }}>
                Upload a screenshot, paste a website URL, or connect a Figma frame to uncover real UI/UX issues, compare Before/After scores, and push non-destructive fixes back to Figma.
              </p>
            </div>
            <div>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setIsCreating(true)}
                data-testid="dashboard-start-audit-btn"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  background: "#0F172A",
                  color: "#FFFFFF",
                }}
              >
                <span>Start Design Audit</span>
                <ArrowRightIcon size={14} />
              </button>
            </div>
          </div>

          <div
            data-testid="workflow-card-code"
            style={{
              background: "#FDFCF9",
              border: "1px solid #E5E2D9",
              borderRadius: "16px",
              padding: "24px",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "24px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 700, color: "#0F172A", letterSpacing: "-0.01em" }}>
                  Design to Code
                </h2>
                <span
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 600,
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#F9F8F4",
                    border: "1px solid #E5E2D9",
                    color: "#334155",
                  }}
                >
                  Direct Conversion
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "#475569" }}>
                Upload a screen or design screenshot and turn it into clean, production-ready code without running a full UX audit first.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", paddingTop: "4px" }}>
                {UX_AUDIT_EXPORT_FORMAT_OPTIONS.map((fmt) => (
                  <span
                    key={fmt.id}
                    style={{
                      fontSize: "12px",
                      fontWeight: 500,
                      padding: "4px 10px",
                      borderRadius: "8px",
                      background: "#F9F8F4",
                      border: "1px solid #E5E2D9",
                      color: "#0F172A",
                    }}
                  >
                    {fmt.label}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setIsDesignToCodeOpen(true)}
                data-testid="dashboard-code-engine-btn"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  background: "#FFFFFF",
                  border: "1.5px solid #0F172A",
                  color: "#0F172A",
                  fontWeight: 600,
                }}
              >
                <span>Convert Design to Code</span>
                <ArrowRightIcon size={14} />
              </button>
            </div>
          </div>
        </section>

        <section className="projects-section" aria-labelledby="projects-heading">
          <div className="section-header">
            <div>
              <h2 id="projects-heading">Recent projects</h2>
              <p>Pick up where you left off</p>
            </div>
            <Link className="text-button" href="/projects" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span>View all</span>
              <ArrowRightIcon size={14} />
            </Link>
          </div>

          {hasLoaded && projects.length === 0 ? (
            <div className="beta-empty-workspace" data-testid="dashboard-empty-state">
              <div className="beta-empty-primary">
                <span className="eyebrow">First project</span>
                <h3>No saved projects yet</h3>
                <p>Choose Design Audit or Design to Code above, or explore the sample workspace beside this card.</p>
              </div>
              <div className="beta-demo-callout" data-testid="demo-project-card">
                <div className="beta-demo-callout-head">
                  <span className="beta-demo-badge">Demo Project</span>
                  <small>Isolated sample</small>
                </div>
                <h3>Northstar Studio (Sample)</h3>
                <p>
                  Explore Before/After redesign, validation, and export without creating a real
                  project or altering real audits.
                </p>
                <Link
                  href="/projects/northstar?demo=1"
                  className="button button-secondary"
                  data-testid="open-demo-project-btn"
                >
                  Open Demo Project
                </Link>
              </div>
            </div>
          ) : (
            <div className="project-grid">
              {recentProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onDuplicate={handleDuplicate}
                  onArchive={handleArchive}
                  onDelete={handleDelete}
                />
              ))}
              <Link
                href="/projects/northstar?demo=1"
                className="new-project-card beta-demo-card-link"
                data-testid="open-demo-project-btn"
              >
                <span className="beta-demo-badge">Demo Project</span>
                <strong>Northstar Studio (Sample)</strong>
                <span>Isolated interactive sandbox that does not affect real projects</span>
              </Link>
            </div>
          )}
        </section>
      </main>

      <CreateProjectDialog
        isOpen={isCreating}
        onClose={() => setIsCreating(false)}
        onCreate={(project) => setProjects((current) => [project, ...current])}
      />

      <DesignToCodeDialog
        isOpen={isDesignToCodeOpen}
        onClose={() => setIsDesignToCodeOpen(false)}
      />
    </AppShell>
  );
}
