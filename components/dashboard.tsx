"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import { ProjectCard } from "@/components/project-card";
import { EarlyAccessOnboarding } from "@/components/beta/early-access-onboarding";
import { useSession } from "@/lib/auth/client";
import type { Project } from "@/lib/domain";

export function Dashboard() {
  const router = useRouter();
  const { user } = useSession();
  const [projects, setProjects] = useState<Project[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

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
            <p className="eyebrow">WORKSPACE OVERVIEW</p>
            <h1>Your workspace</h1>
            <p className="page-description">Keep the experiences you want to improve in one focused workspace.</p>
          </div>
          <button className="button button-primary" type="button" onClick={() => setIsCreating(true)}>
            <span aria-hidden="true">+</span> New project
          </button>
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

        <EarlyAccessOnboarding
          userId={user?.id}
          onCreateProject={() => setIsCreating(true)}
          onOpenDemo={() => router.push("/projects/northstar?demo=1")}
        />

        <section className="welcome-card" aria-labelledby="welcome-heading">
          <div className="welcome-copy">
            <p className="eyebrow eyebrow-green">GOCARA WORKSPACE</p>
            <h2 id="welcome-heading">Turn every product moment into a better experience.</h2>
            <p>
              Start a project when you&apos;re ready to bring an experience into Gocara. Your audits, fixes, and
              exported React components live together here.
            </p>
          </div>
          <div className="welcome-illustration" aria-hidden="true">
            <div className="orbit orbit-large" />
            <div className="orbit orbit-small" />
            <div className="floating-card">
              <span className="line line-short" />
              <span className="line" />
              <span className="illustration-block" />
            </div>
            <span className="spark">✦</span>
          </div>
        </section>

        <section className="projects-section" aria-labelledby="projects-heading">
          <div className="section-header">
            <div>
              <h2 id="projects-heading">Recent projects</h2>
              <p>Pick up where you left off.</p>
            </div>
            <Link className="text-button" href="/projects">
              View all <span aria-hidden="true">→</span>
            </Link>
          </div>

          {hasLoaded && projects.length === 0 ? (
            <div className="beta-empty-workspace" data-testid="dashboard-empty-state">
              <div className="beta-empty-primary">
                <span className="eyebrow">FIRST PROJECT</span>
                <h3>No projects yet</h3>
                <p>Start with a screenshot, website URL, or Figma frame.</p>
                <button
                  type="button"
                  className="button button-primary"
                  data-testid="empty-new-project-btn"
                  onClick={() => setIsCreating(true)}
                >
                  + New project
                </button>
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
              <button className="new-project-card" type="button" onClick={() => setIsCreating(true)}>
                <span className="new-project-icon" aria-hidden="true">+</span>
                <strong>+ New project</strong>
                <span>Start with a screenshot, website URL, or Figma frame.</span>
              </button>
              <Link
                href="/projects/northstar?demo=1"
                className="new-project-card beta-demo-card-link"
                data-testid="open-demo-project-btn"
              >
                <span className="beta-demo-badge">Demo Project</span>
                <strong>Explore Sample Project</strong>
                <span>Isolated interactive sandbox — does not affect real projects.</span>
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
    </AppShell>
  );
}
