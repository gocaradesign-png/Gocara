function hexToFigmaSolidPaint(hex) {
  const clean = hex.replace("#", "").trim();
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 1;

  if (clean.length === 3 || clean.length === 4) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
    if (clean.length === 4) {
      a = parseInt(clean[3] + clean[3], 16) / 255;
    }
  } else if (clean.length === 6 || clean.length === 8) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
    if (clean.length === 8) {
      a = parseInt(clean.slice(6, 8), 16) / 255;
    }
  }

  return {
    type: "SOLID",
    color: { r, g, b },
    opacity: a,
  };
}

async function applyMutationToNode(node, mutation) {
  const prop = mutation.property;
  const val = mutation.newValue;

  // 1. Text node adjustments
  if (node.type === "TEXT") {
    if (prop === "text" && typeof val === "string") {
      if (node.fontName !== figma.mixed) {
        await figma.loadFontAsync(node.fontName);
      }
      node.characters = val;
      return;
    }

    if (prop === "fontSize" && typeof val === "number") {
      if (node.fontName !== figma.mixed) {
        await figma.loadFontAsync(node.fontName);
      }
      node.fontSize = val;
      return;
    }

    if (prop === "color" && typeof val === "string") {
      node.fills = [hexToFigmaSolidPaint(val)];
      return;
    }
  }

  // 2. Fills / Colors on containers, frames, or vector shapes
  if ((prop === "backgroundColor" || prop === "color") && typeof val === "string") {
    if ("fills" in node) {
      node.fills = [hexToFigmaSolidPaint(val)];
      return;
    }
  }

  // 3. Corner radius on frames / rectangles
  if (prop === "borderRadius" && typeof val === "number") {
    if ("cornerRadius" in node) {
      node.cornerRadius = val;
      return;
    }
  }

  // 4. Layout properties (Auto-Layout safety)
  if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE") {
    if (node.layoutMode && node.layoutMode !== "NONE") {
      if (prop === "padding" && typeof val === "number") {
        node.paddingLeft = val;
        node.paddingRight = val;
        node.paddingTop = val;
        node.paddingBottom = val;
        return;
      }

      if (prop === "margin" && typeof val === "number") {
        node.itemSpacing = val;
        return;
      }
    }
  }

  // 5. Geometry resizing
  if ((prop === "width" || prop === "height") && typeof node.resize === "function") {
    const currentW = node.width || 100;
    const currentH = node.height || 100;
    const newW = prop === "width" && typeof val === "number" ? val : currentW;
    const newH = prop === "height" && typeof val === "number" ? val : currentH;
    node.resize(newW, newH);
    return;
  }
}

figma.showUI(__html__, {
  width: 440,
  height: 620,
  themeColors: true,
  title: "Gocara Bridge",
});

figma.ui.onmessage = async (msg) => {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "apply-mutations") {
    const mutations = msg.mutations || [];
    let appliedCount = 0;
    let skippedCount = 0;
    const errors = [];

    for (const mutation of mutations) {
      try {
        const rawNode = await figma.getNodeByIdAsync(mutation.nodeId);
        if (!rawNode) {
          skippedCount++;
          errors.push(`Node not found: ${mutation.nodeId} (${mutation.description})`);
          continue;
        }

        await applyMutationToNode(rawNode, mutation);
        appliedCount++;
      } catch (err) {
        skippedCount++;
        const errMsg = err instanceof Error ? err.message : String(err);
        errors.push(`Failed on ${mutation.nodeId}: ${errMsg}`);
      }
    }

    figma.commitUndo();

    if (appliedCount > 0) {
      figma.notify(`Gocara Bridge: Applied ${appliedCount} design improvements.`);
    } else {
      figma.notify("Gocara Bridge: No nodes matched the canvas.", { error: true });
    }

    figma.ui.postMessage({
      type: "apply-complete",
      appliedCount,
      skippedCount,
      errors,
    });
  }

  if (msg.type === "close-plugin") {
    figma.closePlugin();
  }
};
