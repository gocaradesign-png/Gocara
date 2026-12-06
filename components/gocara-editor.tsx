"use client";

import { type AuditIssue, auditCategoryLabels, type EditableElement, type EditorDocument, type EditorState, type RedesignProposal } from "@/lib/domain";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import Image from "next/image";
import { simulateAttentionHeatmap } from "@/lib/ai/attention-simulation";

type Props = {
  issue: AuditIssue;
  approvedProposal: RedesignProposal | null;
  initialDocument: EditorDocument;
  initialEditorState: EditorState | null;
  sourceScreenshotUrl: string | null;
  sourceDesignInputId: string | undefined;
  sourceImageDimensions: { width: number; height: number } | null;
  onSourceImageDimensions: (dimensions: { width: number; height: number }) => void;
  onBackToImprove: (state: EditorState) => void;
  onApplyImprovement: (state: EditorState) => void;
  onSyncToFigma?: () => void;
};

export function GocaraEditor({
  issue,
  approvedProposal,
  initialDocument,
  initialEditorState,
  sourceScreenshotUrl,
  sourceDesignInputId,
  sourceImageDimensions,
  onSourceImageDimensions,
  onBackToImprove,
  onApplyImprovement,
  onSyncToFigma,
}: Props) {
  const editorInitialDocument = useMemo(
    () => createEditorDocument(initialDocument, sourceDesignInputId, sourceImageDimensions),
    [initialDocument, sourceDesignInputId, sourceImageDimensions],
  );
  const editorInitialState = useMemo<EditorState>(() => {
    if (!initialEditorState) {
      return {
        document: editorInitialDocument,
        selectedElementId: null,
        history: [{ document: editorInitialDocument, selectedElementId: null, changes: [] }],
        historyIndex: 0,
        isDirty: false,
      };
    }

    const history = initialEditorState.history.map((item) => ({
      ...item,
      document: createEditorDocument(item.document, sourceDesignInputId, sourceImageDimensions),
    }));
    return {
      ...initialEditorState,
      document: createEditorDocument(initialEditorState.document, sourceDesignInputId, sourceImageDimensions),
      history,
    };
  }, [editorInitialDocument, initialEditorState, sourceDesignInputId, sourceImageDimensions]);
  const proposalApplication = useMemo(
    () => applyApprovedProposal(editorInitialState, approvedProposal, issue.id),
    [approvedProposal, editorInitialState, issue.id],
  );
  const [originalDocument, setOriginalDocument] = useState(
    proposalApplication.state.history[0]?.document ?? proposalApplication.state.document,
  );
  const [viewMode, setViewMode] = useState<"before" | "after">("after");
  const [editorState, setEditorState] = useState(proposalApplication.state);
  const [proposalApplyNotice] = useState(proposalApplication.notice);
  const [showAttentionHeatmap, setShowAttentionHeatmap] = useState(false);
  const canvasFrameRef = useRef<HTMLDivElement>(null);
  const [canvasScale, setCanvasScale] = useState(1);

  const attentionSimulation = useMemo(() => {
    return simulateAttentionHeatmap(
      viewMode === "before" ? originalDocument : editorState.document,
    );
  }, [viewMode, originalDocument, editorState.document]);

  useEffect(() => {
    const frame = canvasFrameRef.current;
    if (!frame) return;

    const updateScale = () => {
      if (editorState.document.width > 0) {
        setCanvasScale(frame.clientWidth / editorState.document.width);
      }
    };
    const observer = new ResizeObserver(updateScale);
    observer.observe(frame);

    return () => observer.disconnect();
  }, [editorState.document.width]);

  const selectedElement = useMemo(
    () => editorState.document.elements.find((el) => el.id === editorState.selectedElementId) || null,
    [editorState.document.elements, editorState.selectedElementId]
  );

  const canUndo = editorState.historyIndex > 0;
  const canRedo = editorState.historyIndex < editorState.history.length - 1;

  const updateElement = useCallback(
    (elementId: string, updates: Partial<EditableElement>) => {
      setEditorState((prev) => {
        const currentElement = prev.document.elements.find((el) => el.id === elementId);
        const propertyKey = Object.keys(updates)[0] as keyof EditableElement;
        const previousValue = currentElement ? currentElement[propertyKey] : undefined;
        
        const newElements = prev.document.elements.map((el) =>
          el.id === elementId ? { ...el, ...updates } : el
        );
        const newDocument = { ...prev.document, elements: newElements };
        const change = {
          elementId,
          property: propertyKey,
          previousValue,
          newValue: updates[propertyKey],
          timestamp: new Date().toISOString(),
        };
        const newHistory = prev.history.slice(0, prev.historyIndex + 1);
        newHistory.push({
          document: newDocument,
          selectedElementId: prev.selectedElementId,
          changes: [...prev.history[prev.historyIndex].changes, change],
        });
        return {
          ...prev,
          document: newDocument,
          history: newHistory,
          historyIndex: newHistory.length - 1,
          isDirty: true,
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    setEditorState((prev) => ({
      ...prev,
      document: { ...prev.history[prev.historyIndex - 1].document },
      selectedElementId: prev.history[prev.historyIndex - 1].selectedElementId,
      historyIndex: prev.historyIndex - 1,
      isDirty: prev.historyIndex - 1 > 0,
    }));
  }, [canUndo]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    setEditorState((prev) => ({
      ...prev,
      document: { ...prev.history[prev.historyIndex + 1].document },
      selectedElementId: prev.history[prev.historyIndex + 1].selectedElementId,
      historyIndex: prev.historyIndex + 1,
      isDirty: true,
    }));
  }, [canRedo]);

  const handleReset = useCallback(() => {
    if (!confirm("Reset all changes? This will restore the editor to its initial state.")) return;
    setEditorState({
      document: originalDocument,
      selectedElementId: null,
      history: [{ document: originalDocument, selectedElementId: null, changes: [] }],
      historyIndex: 0,
      isDirty: false,
    });
  }, [originalDocument]);

  const handleSourceImageLoad = useCallback((width: number, height: number) => {
    if (!width || !height) return;
    onSourceImageDimensions({ width, height });
    setOriginalDocument((current) => createEditorDocument(current, sourceDesignInputId, { width, height }));
    setEditorState((current) => {
      const document = createEditorDocument(current.document, sourceDesignInputId, { width, height });
      if (document.width === current.document.width && document.height === current.document.height) return current;
      const history = current.history.map((item) => ({
        ...item,
        document: createEditorDocument(item.document, sourceDesignInputId, { width, height }),
      }));
      return {
        ...current,
        document,
        history,
      };
    });
  }, [onSourceImageDimensions, sourceDesignInputId]);

  const handleApply = useCallback(() => {
    onApplyImprovement(editorState);
  }, [onApplyImprovement, editorState]);
  const handleBack = useCallback(() => {
    onBackToImprove(editorState);
  }, [onBackToImprove, editorState]);

  const changes = useMemo(() => {
    const currentChanges = editorState.history[editorState.historyIndex].changes;
    return currentChanges.slice(-10);
  }, [editorState.history, editorState.historyIndex]);

  return (
    <div className="gocara-editor">
      <div className="editor-header">
        <button className="button button-secondary" type="button" onClick={handleBack}>
          ← Back to Improve
        </button>
        <div>
          <p className="eyebrow">GOCARA EDITOR</p>
          <h2>Edit Design</h2>
        </div>
        <div className="editor-header-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo"
          >
            Undo
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo"
          >
            Redo
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={handleReset}
            disabled={!editorState.isDirty}
          >
            Reset
          </button>
          <button className="button button-primary" type="button" onClick={handleApply}>
            Apply Improvement
          </button>
          {onSyncToFigma && (
            <button
              className="button button-secondary"
              type="button"
              onClick={onSyncToFigma}
              title="Push changes to Figma Bridge Plugin"
            >
              Sync to Figma
            </button>
          )}
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-controls">
          <div className="controls-header">
            <p className="eyebrow">CONTROLS</p>
            <h3>Edit Properties</h3>
          </div>
          {selectedElement ? (
            <ElementControls element={selectedElement} onUpdate={updateElement} />
          ) : (
            <div className="no-selection">
              <p>Select an element in the preview to edit its properties.</p>
            </div>
          )}
          <div className="changes-summary">
            <p className="eyebrow">CHANGES</p>
            {proposalApplyNotice && <p className="redesign-provider-note" role="status">{proposalApplyNotice}</p>}
            {changes.length > 0 ? (
              <ul className="changes-list">
                {changes.map((change, index) => (
                  <li key={index}>
                    <strong>{change.property}</strong>
                    <span>
                      {JSON.stringify(change.previousValue)} → {JSON.stringify(change.newValue)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="no-changes">No changes yet</p>
            )}
          </div>
        </div>

        <div className="editor-canvas">
          <div className="canvas-header">
            <div className="view-toggle">
              <button
                className={viewMode === "before" ? "toggle-active" : ""}
                type="button"
                onClick={() => setViewMode("before")}
              >
                Before
              </button>
              <button
                className={viewMode === "after" ? "toggle-active" : ""}
                type="button"
                onClick={() => setViewMode("after")}
              >
                After
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                className={`button ${showAttentionHeatmap ? "button-primary" : "button-secondary"}`}
                onClick={() => setShowAttentionHeatmap(!showAttentionHeatmap)}
                style={{ padding: "4px 10px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                title="Simulate synthetic user attention & visual friction zones"
                aria-pressed={showAttentionHeatmap}
              >
                <span>🔥 Attention Heatmap</span>
              </button>
              <span className="change-count">
                {changes.length} propert{changes.length !== 1 ? "ies" : "y"} changed
              </span>
            </div>
          </div>
          <div className="canvas-area">
            <div className="canvas-stack">
              <div className="canvas-layer-legend" aria-label="Canvas layers">
                {sourceScreenshotUrl
                  ? "Original screenshot · unchanged  |  Example overlays · editable data"
                  : sourceDesignInputId
                    ? "Source screenshot unavailable in this session · editable overlay document"
                    : "Sample canvas · editable elements"}
              </div>
              <div
                className="preview-canvas-frame"
                ref={canvasFrameRef}
                style={{ aspectRatio: `${editorState.document.width} / ${editorState.document.height}` }}
              >
                {viewMode === "before" ? (
                  <EditorCanvas
                    document={originalDocument}
                    sourceScreenshotUrl={sourceScreenshotUrl}
                    canvasScale={canvasScale}
                    onSourceImageLoad={handleSourceImageLoad}
                  />
                ) : (
                  <EditorCanvas
                    document={editorState.document}
                    sourceScreenshotUrl={sourceScreenshotUrl}
                    canvasScale={canvasScale}
                    selectedElementId={editorState.selectedElementId}
                    onSourceImageLoad={handleSourceImageLoad}
                    onSelectElement={(id) =>
                      setEditorState((prev) => ({ ...prev, selectedElementId: id }))
                    }
                  />
                )}
                {showAttentionHeatmap && (
                  <div
                    className="attention-heatmap-overlay"
                    style={{
                      position: "absolute",
                      inset: 0,
                      pointerEvents: "none",
                      zIndex: 30,
                    }}
                    aria-label="Synthetic user attention heatmap overlay"
                  >
                    {attentionSimulation.zones.map((zone) => {
                      const activeDoc = viewMode === "before" ? originalDocument : editorState.document;
                      const docWidth = activeDoc.width || 1280;
                      const docHeight = activeDoc.height || 800;
                      const leftPct = (zone.bounds.x / docWidth) * 100;
                      const topPct = (zone.bounds.y / docHeight) * 100;
                      const widthPct = (zone.bounds.width / docWidth) * 100;
                      const heightPct = (zone.bounds.height / docHeight) * 100;

                      return (
                        <div
                          key={zone.elementId}
                          title={`Focus Rank #${zone.focusRank}: ${zone.explanation}`}
                          style={{
                            position: "absolute",
                            left: `${leftPct}%`,
                            top: `${topPct}%`,
                            width: `${widthPct}%`,
                            height: `${heightPct}%`,
                            background: zone.glowGradient,
                            borderRadius: "6px",
                            boxShadow: `0 0 24px 6px ${zone.intensityColor}`,
                            border: `1.5px dashed ${zone.level === "critical" ? "#ef4444" : zone.level === "high" ? "#f97316" : zone.level === "moderate" ? "#eab308" : "#3b82f6"}`,
                            transition: "all 0.2s ease",
                          }}
                        >
                          <span
                            style={{
                              position: "absolute",
                              top: "-18px",
                              left: "0",
                              background: zone.level === "critical" ? "#ef4444" : zone.level === "high" ? "#f97316" : zone.level === "moderate" ? "#eab308" : "#3b82f6",
                              color: "#ffffff",
                              fontSize: "9px",
                              fontWeight: 700,
                              padding: "1px 5px",
                              borderRadius: "3px",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                            }}
                          >
                            #{zone.focusRank} ({Math.round(zone.score * 100)}%)
                          </span>
                        </div>
                      );
                    })}

                    <div
                      style={{
                        position: "absolute",
                        bottom: "12px",
                        right: "12px",
                        background: "rgba(25, 39, 33, 0.9)",
                        color: "#ffffff",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        fontSize: "11px",
                        backdropFilter: "blur(4px)",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        pointerEvents: "auto",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontWeight: 600 }}>
                        <span>Visual Clarity</span>
                        <span style={{ color: attentionSimulation.summary.overallClarityScore >= 75 ? "#4ade80" : "#facc15" }}>
                          {attentionSimulation.summary.overallClarityScore}/100
                        </span>
                      </div>
                      <div style={{ fontSize: "10px", color: "#9ca3af" }}>
                        Flow: {attentionSimulation.summary.scanpathFlow}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px", fontSize: "10px" }}>
                        <span style={{ color: "#ef4444" }}>● High</span>
                        <span style={{ color: "#f97316" }}>● Med</span>
                        <span style={{ color: "#3b82f6" }}>● Cold</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="editor-context">
          <div className="context-header">
            <p className="eyebrow">ISSUE CONTEXT</p>
            <h3>{issue.title}</h3>
          </div>
          <div className="context-body">
            <div className="context-meta">
              <span className={`severity severity-${issue.severity}`}>{issue.severity}</span>
              <span className="issue-category">{auditCategoryLabels[issue.category]}</span>
            </div>
            <div className="context-section">
              <strong>Problem</strong>
              <p>{issue.problem}</p>
            </div>
            <div className="context-section">
              <strong>Why it matters</strong>
              <p>{issue.whyItMatters}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ElementControls({ element, onUpdate }: { element: EditableElement; onUpdate: (id: string, updates: Partial<EditableElement>) => void }) {
  return (
    <div className="element-controls">
      {(element.type === "text" || element.type === "button") && (
        <>
          <ControlGroup label="Text">
            <input
              type="text"
              value={element.text || ""}
              onChange={(e) => onUpdate(element.id, { text: e.target.value })}
              aria-label="Text content"
            />
          </ControlGroup>
          <ControlGroup label="Font Size">
            <input
              type="number"
              value={element.fontSize || 16}
              onChange={(e) => onUpdate(element.id, { fontSize: parseInt(e.target.value) })}
              min="8"
              max="72"
              aria-label="Font size"
            />
          </ControlGroup>
          <ControlGroup label="Font Weight">
            <select
              value={element.fontWeight || 400}
              onChange={(e) => onUpdate(element.id, { fontWeight: parseInt(e.target.value) })}
              aria-label="Font weight"
            >
              <option value={300}>Light</option>
              <option value={400}>Regular</option>
              <option value={500}>Medium</option>
              <option value={600}>Semibold</option>
              <option value={700}>Bold</option>
            </select>
          </ControlGroup>
        </>
      )}
      <ControlGroup label="Text Color">
        <input
          type="color"
          value={element.color || "#000000"}
          onChange={(e) => onUpdate(element.id, { color: e.target.value })}
          aria-label="Text color"
        />
      </ControlGroup>
      <ControlGroup label="Background Color">
        <input
          type="color"
          value={element.backgroundColor || "#ffffff"}
          onChange={(e) => onUpdate(element.id, { backgroundColor: e.target.value })}
          aria-label="Background color"
        />
      </ControlGroup>
      <ControlGroup label="Width">
        <input
          type="number"
          value={element.width}
          onChange={(e) => onUpdate(element.id, { width: parseInt(e.target.value) })}
          min="10"
          aria-label="Width"
        />
      </ControlGroup>
      <ControlGroup label="X Position">
        <input
          type="number"
          value={element.x}
          onChange={(e) => onUpdate(element.id, { x: parseInt(e.target.value) })}
          aria-label="X position"
        />
      </ControlGroup>
      <ControlGroup label="Y Position">
        <input
          type="number"
          value={element.y}
          onChange={(e) => onUpdate(element.id, { y: parseInt(e.target.value) })}
          aria-label="Y position"
        />
      </ControlGroup>
      <ControlGroup label="Height">
        <input
          type="number"
          value={element.height}
          onChange={(e) => onUpdate(element.id, { height: parseInt(e.target.value) })}
          min="10"
          aria-label="Height"
        />
      </ControlGroup>
      <ControlGroup label="Border Radius">
        <input
          type="number"
          value={element.borderRadius || 0}
          onChange={(e) => onUpdate(element.id, { borderRadius: parseInt(e.target.value) })}
          min="0"
          aria-label="Border radius"
        />
      </ControlGroup>
      <ControlGroup label="Padding">
        <input
          type="number"
          value={element.padding || 0}
          onChange={(e) => onUpdate(element.id, { padding: parseInt(e.target.value) })}
          min="0"
          aria-label="Padding"
        />
      </ControlGroup>
      <ControlGroup label="Margin">
        <input
          type="number"
          value={element.margin || 0}
          onChange={(e) => onUpdate(element.id, { margin: parseInt(e.target.value) })}
          min="0"
          aria-label="Margin"
        />
      </ControlGroup>
      {(element.type === "text" || element.type === "button") && (
        <ControlGroup label="Alignment">
          <div className="alignment-options">
            <button
              className={element.alignment === "left" ? "alignment-active" : ""}
              type="button"
              onClick={() => onUpdate(element.id, { alignment: "left" })}
              aria-label="Align left"
            >
              Left
            </button>
            <button
              className={element.alignment === "center" ? "alignment-active" : ""}
              type="button"
              onClick={() => onUpdate(element.id, { alignment: "center" })}
              aria-label="Align center"
            >
              Center
            </button>
            <button
              className={element.alignment === "right" ? "alignment-active" : ""}
              type="button"
              onClick={() => onUpdate(element.id, { alignment: "right" })}
              aria-label="Align right"
            >
              Right
            </button>
          </div>
        </ControlGroup>
      )}
    </div>
  );
}

function ControlGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="control-group">
      <label>{label}</label>
      {children}
    </div>
  );
}

function EditorCanvas({
  document,
  sourceScreenshotUrl,
  canvasScale,
  selectedElementId = null,
  onSourceImageLoad,
  onSelectElement,
}: {
  document: EditorDocument;
  sourceScreenshotUrl: string | null;
  canvasScale: number;
  selectedElementId?: string | null;
  onSourceImageLoad: (width: number, height: number) => void;
  onSelectElement?: (id: string) => void;
}) {
  return (
    <div
      className={`preview-canvas ${onSelectElement ? "after-canvas" : "before-canvas"}`}
      style={{
        width: document.width,
        height: document.height,
        backgroundColor: document.backgroundColor,
        transform: `scale(${canvasScale})`,
      }}
    >
      {sourceScreenshotUrl && (
        <Image
          className="preview-source-image"
          src={sourceScreenshotUrl}
          alt="Original uploaded screenshot, unchanged"
          draggable={false}
          fill
          unoptimized
          sizes="(max-width: 800px) 100vw, 800px"
          onLoad={(event) => onSourceImageLoad(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)}
        />
      )}
      <div className="preview-overlay-layer" role="group" aria-label="Editable overlay layer">
        {document.elements.map((element) => {
          const elementContent = (
            <>
              {element.text}
            </>
          );
          const elementStyle = {
            position: "absolute" as const,
            left: element.x,
            top: element.y,
            width: element.width,
            height: element.height,
            fontSize: element.fontSize,
            fontWeight: element.fontWeight,
            color: element.color,
            backgroundColor: element.backgroundColor,
            borderRadius: element.borderRadius,
            padding: element.padding,
            textAlign: element.alignment,
            display: "flex",
            alignItems: "center",
            justifyContent: element.alignment === "center" ? "center" : element.alignment === "right" ? "flex-end" : "flex-start",
          };

          return onSelectElement ? (
            <div
              key={element.id}
              className={`preview-element ${selectedElementId === element.id ? "element-selected" : ""}`}
              style={{ ...elementStyle, cursor: "pointer" }}
              onClick={() => onSelectElement(element.id)}
              role="button"
              tabIndex={0}
              aria-label={`Select ${element.type} element`}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectElement(element.id);
                }
              }}
            >
              {elementContent}
            </div>
          ) : (
            <div key={element.id} className="preview-element" style={elementStyle}>
              {elementContent}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function applyApprovedProposal(
  initialState: EditorState,
  proposal: RedesignProposal | null,
  issueId: string,
): { state: EditorState; notice: string | null } {
  if (!proposal || proposal.status !== "approved") {
    return { state: initialState, notice: null };
  }
  if (proposal.designInputId !== initialState.document.sourceDesignInputId ||
    !proposal.sourceIssueIds.includes(issueId)) {
    return {
      state: initialState,
      notice: "Proposal changes were not applied because they target a different design input.",
    };
  }

  const allowedProperties = new Set<keyof EditableElement>([
    "text", "x", "y", "width", "height", "fontSize", "fontWeight", "color",
    "backgroundColor", "borderRadius", "padding", "margin", "alignment",
  ]);
  let state = initialState;
  let applied = 0;
  let skipped = 0;
  let conflicts = 0;
  let missingElements = 0;
  let unsupported = 0;

  for (const change of proposal.changes) {
    const elements = state.document.elements;
    const targetIndex = elements.findIndex((element) => element.id === change.elementId);
    if (!change.id || !change.elementId || !change.reason || !Array.isArray(change.changedProperties) ||
      !["add", "update", "remove"].includes(change.operation)) {
      skipped += 1;
      unsupported += 1;
      continue;
    }

    let nextElements: EditableElement[];
    let actualChanges: EditorState["history"][number]["changes"];
    if (change.operation === "add") {
      if (targetIndex !== -1 || !isEditableElement(change.after) ||
        change.after.id !== change.elementId || change.before !== undefined ||
        !hasExactChangedProperties(change.after, change.changedProperties, allowedProperties, true)) {
        skipped += 1;
        unsupported += 1;
        continue;
      }
      nextElements = [...elements, change.after];
      actualChanges = [{
        elementId: change.elementId,
        property: "element",
        previousValue: undefined,
        newValue: JSON.stringify(change.after),
        timestamp: new Date().toISOString(),
      }];
    } else if (change.operation === "remove") {
      const existing = elements[targetIndex];
      if (!existing) {
        skipped += 1;
        missingElements += 1;
        continue;
      }
      if (change.after !== undefined || change.changedProperties.length !== 0) {
        skipped += 1;
        unsupported += 1;
        continue;
      }
      nextElements = elements.filter((element) => element.id !== change.elementId);
      actualChanges = [{
        elementId: change.elementId,
        property: "element",
        previousValue: JSON.stringify(existing),
        newValue: undefined,
        timestamp: new Date().toISOString(),
      }];
    } else {
      const existing = elements[targetIndex];
      if (!existing) {
        skipped += 1;
        missingElements += 1;
        continue;
      }
      if (!isRecord(change.after) ||
        !hasExactChangedProperties(change.after, change.changedProperties, allowedProperties, false)) {
        skipped += 1;
        unsupported += 1;
        continue;
      }
      if (change.changedProperties.some((property) =>
        !change.before ||
        !Object.prototype.hasOwnProperty.call(change.before, property) ||
        !Object.is(existing[property], change.before[property]),
      )) {
        skipped += 1;
        conflicts += 1;
        continue;
      }
      const updated = { ...existing, ...change.after };
      if (!isEditableElement(updated) || updated.id !== existing.id || updated.type !== existing.type) {
        skipped += 1;
        unsupported += 1;
        continue;
      }
      actualChanges = change.changedProperties.flatMap((property) => {
        const previousValue = toHistoryValue(existing[property]);
        const newValue = toHistoryValue(updated[property]);
        if (previousValue === newValue) return [];
        return [{
          elementId: change.elementId,
          property,
          previousValue,
          newValue,
          timestamp: new Date().toISOString(),
        }];
      });
      if (actualChanges.length === 0) {
        skipped += 1;
        unsupported += 1;
        continue;
      }
      nextElements = elements.map((element, index) => index === targetIndex ? updated : element);
    }

    const nextDocument = { ...state.document, elements: nextElements };
    const currentHistory = state.history[state.historyIndex];
    const history = state.history.slice(0, state.historyIndex + 1);
    history.push({
      document: nextDocument,
      selectedElementId: state.selectedElementId,
      changes: [...currentHistory.changes, ...actualChanges],
    });
    state = {
      ...state,
      document: nextDocument,
      selectedElementId: nextElements.some((element) => element.id === state.selectedElementId)
        ? state.selectedElementId
        : null,
      history,
      historyIndex: history.length - 1,
      isDirty: true,
    };
    applied += 1;
  }

  if (skipped === 0 && applied === 0) {
    return { state, notice: "This approved proposal did not contain applicable editor changes." };
  }
  const details = [
    conflicts > 0 ? `${conflicts} conflicted change${conflicts === 1 ? "" : "s"}` : "",
    missingElements > 0 ? `${missingElements} missing element${missingElements === 1 ? "" : "s"}` : "",
    unsupported > 0 ? `${unsupported} unsupported change${unsupported === 1 ? "" : "s"}` : "",
  ].filter(Boolean).join(", ");
  const notice = skipped > 0
    ? `Applied ${applied} proposed change${applied === 1 ? "" : "s"}; skipped ${details || `${skipped} unsafe change${skipped === 1 ? "" : "s"}`}.`
    : `Applied ${applied} approved change${applied === 1 ? "" : "s"} to the editable overlay.`;
  return { state, notice };
}

function hasExactChangedProperties(
  values: object,
  properties: (keyof EditableElement)[],
  allowed: Set<keyof EditableElement>,
  adding: boolean,
): boolean {
  const keys = Object.keys(values).filter((key) => adding ? key !== "id" && key !== "type" : true);
  return properties.length === keys.length &&
    new Set(properties).size === properties.length &&
    properties.every((property) => allowed.has(property) && Object.prototype.hasOwnProperty.call(values, property)) &&
    keys.every((key) => properties.includes(key as keyof EditableElement));
}

function isEditableElement(value: unknown): value is EditableElement {
  if (!isRecord(value)) return false;
  const validKeys = new Set([
    "id", "type", "text", "x", "y", "width", "height", "fontSize", "fontWeight",
    "color", "backgroundColor", "borderRadius", "padding", "margin", "alignment", "figmaNodeId",
  ]);
  if (Object.keys(value).some((key) => !validKeys.has(key))) return false;
  if (typeof value.id !== "string" || !value.id || !["text", "button", "container", "image", "input"].includes(String(value.type))) return false;
  const { x, y, width, height } = value;
  if (typeof x !== "number" || !Number.isFinite(x) ||
    typeof y !== "number" || !Number.isFinite(y) ||
    typeof width !== "number" || !Number.isFinite(width) ||
    typeof height !== "number" || !Number.isFinite(height) ||
    width < 1 || width > 20000 || height < 1 || height > 20000 ||
    Math.abs(x) > 20000 || Math.abs(y) > 20000) return false;
  if (value.text !== undefined && (typeof value.text !== "string" || value.text.length > 2000)) return false;
  if (value.alignment !== undefined && !["left", "center", "right"].includes(String(value.alignment))) return false;
  for (const key of ["color", "backgroundColor"] as const) {
    const color = value[key];
    if (color !== undefined && (typeof color !== "string" || color.length > 64 ||
      !(/^(#[0-9a-f]{3,8}|transparent|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/i).test(color))) return false;
  }
  for (const key of ["fontSize", "fontWeight", "borderRadius", "padding", "margin"] as const) {
    const number = value[key];
    if (number !== undefined && (typeof number !== "number" || !Number.isFinite(number))) return false;
    if (typeof number === "number" && (
      (key === "fontSize" && (number < 1 || number > 200)) ||
      (key === "fontWeight" && (number < 100 || number > 900)) ||
      (["borderRadius", "padding", "margin"].includes(key) && (number < 0 || number > 2000))
    )) return false;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toHistoryValue(value: unknown): string | number | undefined {
  if (typeof value === "string" || typeof value === "number") return value;
  return undefined;
}

function createEditorDocument(
  document: EditorDocument,
  sourceDesignInputId: string | undefined,
  dimensions: { width: number; height: number } | null,
): EditorDocument {
  const sourceWidth = document.width;
  const sourceHeight = document.height;
  const width = dimensions?.width && dimensions.width > 0 ? dimensions.width : sourceWidth;
  const height = dimensions?.height && dimensions.height > 0 ? dimensions.height : sourceHeight;
  const scaleX = width / sourceWidth;
  const scaleY = height / sourceHeight;
  const scaleStyle = Math.sqrt(scaleX * scaleY);

  return {
    ...document,
    ...(sourceDesignInputId ? { sourceDesignInputId } : {}),
    width,
    height,
    elements: document.elements.map((element) => ({
      ...element,
      x: element.x * scaleX,
      y: element.y * scaleY,
      width: element.width * scaleX,
      height: element.height * scaleY,
      ...(element.fontSize !== undefined ? { fontSize: element.fontSize * scaleStyle } : {}),
      ...(element.padding !== undefined ? { padding: element.padding * scaleStyle } : {}),
      ...(element.margin !== undefined ? { margin: element.margin * scaleStyle } : {}),
      ...(element.borderRadius !== undefined ? { borderRadius: element.borderRadius * scaleStyle } : {}),
    })),
  };
}
