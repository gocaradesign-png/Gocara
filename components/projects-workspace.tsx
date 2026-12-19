"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import { ProjectCard } from "@/components/project-card";
import type { Project } from "@/lib/domain";
import { ApplicationState } from "@/components/application-state";
import { PlusIcon, SearchIcon } from "@/components/ui/icons";

type Filter = "All" | Project["status"];
type SortBy = "updated" | "created" | "name";

export function ProjectsWorkspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>("All");
  const [sortBy, setSortBy] = useState<SortBy>("updated");
  const [query, setQuery] = useState("");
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
        // Keep current state on network failure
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
      // Fallback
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

  const visibleProjects = useMemo(() => {
    let result = projects.filter(
      (project) =>
        (filter === "All" || project.status === filter) &&
        (project.name.toLowerCase().includes(query.trim().toLowerCase()) ||
          (project.description && project.description.toLowerCase().includes(query.trim().toLowerCase()))),
    );

    if (sortBy === "name") {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "created") {
      result = [...result].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    } else {
      result = [...result].sort((a, b) =>
        (b.updatedAt || b.updated || "").localeCompare(a.updatedAt || a.updated || ""),
      );
    }

    return result;
  }, [filter, projects, query, sortBy]);

  const filters: Filter[] = ["All", "In progress", "Draft", "Archived"];

  return (
    <AppShell currentPage="Projects" requireAuth>
      <main className="workspace-content projects-page">
        <header className="page-header">
          <div>
            <p className="eyebrow">Projects</p>
            <h1>All projects</h1>
            <p className="page-description">Your local workspace is ready for your next UI and UX audit</p>
          </div>
          <button className="button button-primary" type="button" onClick={() => setIsCreating(true)}>
            <PlusIcon size={16} />
            <span>New project</span>
          </button>
        </header>

        <section className="project-toolbar" aria-label="Project filters" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label className="search-field" style={{ flex: 1, minWidth: 200 }}>
            <SearchIcon size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              aria-label="Search projects"
            />
          </label>

          <div className="filter-tabs">
            {filters.map((item) => (
              <button
                type="button"
                onClick={() => setFilter(item)}
                className={filter === item ? "filter-tab filter-tab-active" : "filter-tab"}
                key={item}
              >
                {item}
                <span>
                  {item === "All"
                    ? projects.length
                    : projects.filter((project) => project.status === item).length}
                </span>
              </button>
            ))}
          </div>

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
            <label htmlFor="sort-select" style={{ fontSize: 14, color: "#3c4453", fontWeight: 600 }}>
              Sort:
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              style={{
                height: 38,
                padding: "0 12px",
                border: "1px solid #e6e3da",
                borderRadius: 10,
                background: "#ffffff",
                color: "#111622",
                fontSize: 14,
              }}
            >
              <option value="updated">Recently Updated</option>
              <option value="created">Newest Created</option>
              <option value="name">Alphabetical (A-Z)</option>
            </select>
          </div>
        </section>

        {visibleProjects.length ? (
          <div className="projects-grid projects-grid-full">
            {visibleProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onDuplicate={handleDuplicate}
                onArchive={handleArchive}
                onDelete={handleDelete}
              />
            ))}
          </div>
        ) : !hasLoaded ? (
          <div className="beta-loading-projects" style={{ padding: "32px 0", color: "#657082", fontSize: "14px" }}>
            Loading your workspace projects...
          </div>
        ) : (
          <ApplicationState
            tone="empty"
            title={projects.length === 0 ? "Create your first project" : "No projects found"}
            description={
              projects.length === 0
                ? "Start with a screenshot, website URL, or Figma frame."
                : query
                ? `There isn’t a project matching “${query}”.`
                : "There are no projects in this view yet."
            }
            action={
              projects.length === 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center" }}>
                  <button
                    className="button button-primary"
                    data-testid="empty-new-project-btn"
                    type="button"
                    onClick={() => setIsCreating(true)}
                  >
                    + New project
                  </button>
                  <Link
                    href="/projects/northstar?demo=1"
                    className="button button-secondary"
                    data-testid="open-demo-project-btn"
                  >
                    Demo Project (Sample)
                  </Link>
                </div>
              ) : (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    setFilter("All");
                    setQuery("");
                  }}
                >
                  Clear filters
                </button>
              )
            }
          />
        )}
      </main>

      <CreateProjectDialog
        isOpen={isCreating}
        onClose={() => setIsCreating(false)}
        onCreate={(project) => setProjects((current) => [project, ...current])}
      />
    </AppShell>
  );
}
