"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { Project } from "@/lib/domain";
import { CloseIcon } from "@/components/ui/icons";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (project: Project) => void;
}

export function CreateProjectDialog({ isOpen, onClose, onCreate }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState<Project["type"]>("WEBSITE");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  function dismiss() {
    setName("");
    setType("WEBSITE");
    setDescription("");
    setError(null);
    setLoading(false);
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

    setError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          type,
          description: description.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "Failed to create project");
      }

      const { project } = await response.json();
      onCreate(project);
      dismiss();
      router.push(`/projects/${project.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create project. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="create-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
      >
        <button
          className="dialog-close"
          type="button"
          onClick={dismiss}
          aria-label="Close create project dialog"
          style={{ display: "grid", placeItems: "center" }}
        >
          <CloseIcon size={16} />
        </button>
        <p className="eyebrow eyebrow-green">New project</p>
        <h2 id="create-project-title">Create a project workspace</h2>
        <p>Projects are saved to your local workspace database.</p>

        {error && (
          <div
            style={{
              padding: "10px 14px",
              marginBottom: 16,
              borderRadius: 8,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={submit}>
          <label>
            Project name
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Acme marketing site"
              required
            />
          </label>

          <label style={{ marginTop: 12 }}>
            Description <span style={{ color: "var(--muted)", fontWeight: 400 }}>(optional)</span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="e.g. Redesigning checkout flow for higher conversion"
            />
          </label>

          <fieldset style={{ marginTop: 16 }}>
            <legend>What are you improving?</legend>
            <div className="type-options">
              <label className={type === "WEBSITE" ? "type-option type-option-active" : "type-option"}>
                <input
                  type="radio"
                  name="projectType"
                  value="WEBSITE"
                  checked={type === "WEBSITE"}
                  onChange={() => setType("WEBSITE")}
                />
                Website
              </label>
              <label className={type === "MOBILE APP" ? "type-option type-option-active" : "type-option"}>
                <input
                  type="radio"
                  name="projectType"
                  value="MOBILE APP"
                  checked={type === "MOBILE APP"}
                  onChange={() => setType("MOBILE APP")}
                />
                Mobile app
              </label>
            </div>
          </fieldset>

          <div className="dialog-actions">
            <button className="button button-secondary" type="button" onClick={dismiss} disabled={loading}>
              Cancel
            </button>
            <button className="button button-primary" type="submit" disabled={loading}>
              {loading ? "Creating..." : "Create project"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
