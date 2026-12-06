export default function ProjectLoading() {
  return (
    <main className="workspace-content">
      <div className="loading-project" aria-label="Loading project">
        <span className="loading-avatar" />
        <div><span className="loading-line loading-line-short" /><span className="loading-line" /></div>
      </div>
      <div className="loading-panel" />
    </main>
  );
}
