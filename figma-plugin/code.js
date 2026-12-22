"use strict";
const GOCARA_STORAGE_KEY = "gocara_plugin_settings";
const MAX_EXTRACTED_NODES = 1000;
const MAX_EXTRACTED_DEPTH = 8;
const MAX_EXPORT_PNG_BYTES = 5500000;
const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function encodeBytesToBase64(bytes) {
    if (typeof figma.base64Encode === "function") {
        return figma.base64Encode(bytes);
    }
    let output = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i] ?? 0;
        const b = i + 1 < bytes.length ? (bytes[i + 1] ?? 0) : 0;
        const c = i + 2 < bytes.length ? (bytes[i + 2] ?? 0) : 0;
        const triple = (a << 16) | (b << 8) | c;
        output += BASE64_CHARS[(triple >> 18) & 63];
        output += BASE64_CHARS[(triple >> 12) & 63];
        output += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 63] : "=";
        output += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : "=";
    }
    return output;
}
function rgbChannelToHex(value) {
    const clamped = Math.max(0, Math.min(255, Math.round(value * 255)));
    return clamped.toString(16).padStart(2, "0").toUpperCase();
}
function figmaPaintToHexList(paints) {
    if (!paints || paints === figma.mixed || !Array.isArray(paints)) {
        return { colors: [], hasImagePaint: false };
    }
    const colors = [];
    let hasImagePaint = false;
    for (const paint of paints) {
        if (!paint || paint.visible === false)
            continue;
        if (paint.type === "IMAGE") {
            hasImagePaint = true;
            continue;
        }
        if (paint.type === "SOLID" && paint.color) {
            if (typeof paint.opacity === "number" && paint.opacity <= 0.01)
                continue;
            const hex = "#" +
                rgbChannelToHex(paint.color.r) +
                rgbChannelToHex(paint.color.g) +
                rgbChannelToHex(paint.color.b);
            colors.push(hex);
        }
    }
    return { colors, hasImagePaint };
}
function resolveFontWeightFromStyle(style) {
    const normalized = style.toLowerCase();
    if (normalized.includes("black") || normalized.includes("heavy"))
        return 900;
    if (normalized.includes("extrabold") || normalized.includes("extra bold"))
        return 800;
    if (normalized.includes("semibold") || normalized.includes("semi bold") || normalized.includes("demibold")) {
        return 600;
    }
    if (normalized.includes("bold"))
        return 700;
    if (normalized.includes("medium"))
        return 500;
    if (normalized.includes("light"))
        return 300;
    if (normalized.includes("thin") || normalized.includes("hairline"))
        return 100;
    return 400;
}
function resolveTextFontMetrics(node) {
    let fontSize;
    if (typeof node.fontSize === "number" && Number.isFinite(node.fontSize) && node.fontSize > 0) {
        fontSize = Math.round(node.fontSize * 10) / 10;
    }
    else if (node.fontSize === figma.mixed &&
        typeof node.getRangeFontSize === "function" &&
        typeof node.characters === "string" &&
        node.characters.length > 0) {
        const first = node.getRangeFontSize(0, 1);
        if (typeof first === "number" && Number.isFinite(first) && first > 0) {
            fontSize = Math.round(first * 10) / 10;
        }
    }
    let fontWeight;
    if (node.fontName && node.fontName !== figma.mixed && typeof node.fontName === "object") {
        fontWeight = resolveFontWeightFromStyle(node.fontName.style);
    }
    else if (node.fontName === figma.mixed &&
        typeof node.getRangeFontName === "function" &&
        typeof node.characters === "string" &&
        node.characters.length > 0) {
        const firstFont = node.getRangeFontName(0, 1);
        if (firstFont && firstFont !== figma.mixed && typeof firstFont === "object") {
            fontWeight = resolveFontWeightFromStyle(firstFont.style);
        }
    }
    let lineHeight;
    if (node.lineHeight && node.lineHeight !== figma.mixed && typeof node.lineHeight === "object") {
        if (node.lineHeight.unit === "PIXELS" && Number.isFinite(node.lineHeight.value)) {
            lineHeight = Math.round(node.lineHeight.value * 10) / 10;
        }
        else if (node.lineHeight.unit === "PERCENT" &&
            Number.isFinite(node.lineHeight.value) &&
            fontSize) {
            lineHeight = Math.round(((fontSize * node.lineHeight.value) / 100) * 10) / 10;
        }
    }
    return { fontSize, fontWeight, lineHeight };
}
function getSelectionBounds(node) {
    const box = node.absoluteBoundingBox;
    if (box &&
        typeof box.width === "number" &&
        typeof box.height === "number" &&
        Number.isFinite(box.width) &&
        Number.isFinite(box.height)) {
        return {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
        };
    }
    return {
        x: typeof node.x === "number" ? node.x : 0,
        y: typeof node.y === "number" ? node.y : 0,
        width: typeof node.width === "number" ? node.width : 0,
        height: typeof node.height === "number" ? node.height : 0,
    };
}
function extractNodeTreeFromRoot(root) {
    const rootBox = getSelectionBounds(root);
    const rootWidth = Math.max(1, Math.round(rootBox.width));
    const rootHeight = Math.max(1, Math.round(rootBox.height));
    const rootFills = figmaPaintToHexList(root.fills);
    const backgroundColor = rootFills.colors[0] ?? "#FFFFFF";
    const nodes = [];
    function visit(node, parentId, depth, fallbackOffsetX, fallbackOffsetY) {
        if (nodes.length >= MAX_EXTRACTED_NODES || depth > MAX_EXTRACTED_DEPTH) {
            return;
        }
        if (node.visible === false) {
            return;
        }
        const box = node.absoluteBoundingBox;
        const rawRelX = depth === 0
            ? 0
            : box
                ? box.x - rootBox.x
                : fallbackOffsetX + (typeof node.x === "number" ? node.x : 0);
        const rawRelY = depth === 0
            ? 0
            : box
                ? box.y - rootBox.y
                : fallbackOffsetY + (typeof node.y === "number" ? node.y : 0);
        const nodeW = box?.width ?? (typeof node.width === "number" ? node.width : 0);
        const nodeH = box?.height ?? (typeof node.height === "number" ? node.height : 0);
        const fillResult = figmaPaintToHexList(node.fills);
        const strokeResult = figmaPaintToHexList(node.strokes);
        const extracted = {
            nodeId: node.id,
            nodeName: node.name || node.type || "Layer",
            nodeType: node.type,
            fills: fillResult.colors,
            strokes: strokeResult.colors,
            x: Math.round(rawRelX),
            y: Math.round(rawRelY),
            width: Math.max(1, Math.round(nodeW)),
            height: Math.max(1, Math.round(nodeH)),
            depth,
            ...(parentId ? { parentId } : {}),
        };
        if (fillResult.hasImagePaint) {
            extracted.isImageAsset = true;
        }
        if (typeof node.cornerRadius === "number" && Number.isFinite(node.cornerRadius) && node.cornerRadius > 0) {
            extracted.cornerRadius = Math.round(node.cornerRadius);
        }
        if (typeof node.layoutMode === "string" && node.layoutMode !== "NONE") {
            extracted.layoutMode = node.layoutMode;
            if (typeof node.itemSpacing === "number" && Number.isFinite(node.itemSpacing)) {
                extracted.itemSpacing = Math.round(node.itemSpacing);
            }
            if (typeof node.paddingTop === "number")
                extracted.paddingTop = Math.round(node.paddingTop);
            if (typeof node.paddingRight === "number")
                extracted.paddingRight = Math.round(node.paddingRight);
            if (typeof node.paddingBottom === "number")
                extracted.paddingBottom = Math.round(node.paddingBottom);
            if (typeof node.paddingLeft === "number")
                extracted.paddingLeft = Math.round(node.paddingLeft);
        }
        if (node.type === "TEXT") {
            if (typeof node.characters === "string") {
                extracted.characters = node.characters;
            }
            const metrics = resolveTextFontMetrics(node);
            if (metrics.fontSize !== undefined)
                extracted.fontSize = metrics.fontSize;
            if (metrics.fontWeight !== undefined)
                extracted.fontWeight = metrics.fontWeight;
            if (metrics.lineHeight !== undefined)
                extracted.lineHeight = metrics.lineHeight;
            if (node.textAlignHorizontal === "LEFT" ||
                node.textAlignHorizontal === "CENTER" ||
                node.textAlignHorizontal === "RIGHT") {
                extracted.textAlignHorizontal = node.textAlignHorizontal;
            }
            else if (node.textAlignHorizontal === "JUSTIFIED") {
                extracted.textAlignHorizontal = "LEFT";
            }
        }
        nodes.push(extracted);
        if (Array.isArray(node.children)) {
            const nextOffsetX = depth === 0 ? 0 : rawRelX;
            const nextOffsetY = depth === 0 ? 0 : rawRelY;
            for (const child of node.children) {
                if (nodes.length >= MAX_EXTRACTED_NODES)
                    break;
                visit(child, node.id, depth + 1, nextOffsetX, nextOffsetY);
            }
        }
    }
    visit(root, undefined, 0, 0, 0);
    return {
        nodes,
        backgroundColor,
        width: rootWidth,
        height: rootHeight,
    };
}
function validateSingleSelection() {
    const selection = figma.currentPage.selection;
    if (!selection || selection.length === 0) {
        return {
            ok: false,
            status: "empty",
            message: "Select a frame in Figma to continue.",
        };
    }
    if (selection.length > 1) {
        return {
            ok: false,
            status: "multiple",
            message: "Please select a single frame or component to audit.",
        };
    }
    const node = selection[0];
    const bounds = getSelectionBounds(node);
    if (typeof node.exportAsync !== "function" || bounds.width < 10 || bounds.height < 10) {
        return {
            ok: false,
            status: "invalid",
            message: "Select a renderable frame or component (at least 10×10px) to audit.",
        };
    }
    return {
        ok: true,
        node,
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
    };
}
function countVisibleLayers(node, limit = MAX_EXTRACTED_NODES) {
    if (node.visible === false)
        return 0;
    let count = 1;
    if (Array.isArray(node.children)) {
        for (const child of node.children) {
            if (count >= limit)
                break;
            count += countVisibleLayers(child, limit - count);
        }
    }
    return count;
}
function postSelectionState() {
    const check = validateSingleSelection();
    if (!check.ok) {
        figma.ui.postMessage({
            type: "selection-state",
            status: check.status,
            message: check.message,
        });
        return;
    }
    figma.ui.postMessage({
        type: "selection-state",
        status: "ready",
        frameName: check.node.name || "Untitled Frame",
        nodeId: check.node.id,
        nodeType: check.node.type,
        width: check.width,
        height: check.height,
        layerCount: countVisibleLayers(check.node),
    });
}
async function exportFramePngBounded(node, width, height) {
    if (typeof node.exportAsync !== "function") {
        throw new Error("Selected layer does not support PNG image export.");
    }
    const initialScale = Math.max(width, height) > 1600 ? 1 : 2;
    let bytes = await node.exportAsync({
        format: "PNG",
        constraint: { type: "SCALE", value: initialScale },
    });
    if (bytes.byteLength > MAX_EXPORT_PNG_BYTES && initialScale > 1) {
        bytes = await node.exportAsync({
            format: "PNG",
            constraint: { type: "SCALE", value: 1 },
        });
    }
    if (bytes.byteLength > MAX_EXPORT_PNG_BYTES && width > 1280) {
        bytes = await node.exportAsync({
            format: "PNG",
            constraint: { type: "WIDTH", value: 1280 },
        });
    }
    if (bytes.byteLength > MAX_EXPORT_PNG_BYTES) {
        throw new Error("Selected frame PNG export is larger than 5.5 MB. Try a smaller frame.");
    }
    return bytes;
}
function isAllowedExternalUrl(rawUrl) {
    if (typeof rawUrl !== "string")
        return false;
    const trimmed = rawUrl.trim();
    return (trimmed.startsWith("https://www.gocaradesign.in/") ||
        trimmed.startsWith("https://gocaradesign.in/") ||
        trimmed.startsWith("https://gocara-pi.vercel.app/") ||
        trimmed.startsWith("http://localhost:3000/") ||
        trimmed.startsWith("http://127.0.0.1:3000/"));
}
async function handleIncomingMessage(rawMessage) {
    if (!rawMessage || typeof rawMessage !== "object")
        return;
    const msg = rawMessage;
    if (msg.type === "ui-ready") {
        try {
            const saved = await figma.clientStorage.getAsync(GOCARA_STORAGE_KEY);
            figma.ui.postMessage({
                type: "settings-loaded",
                settings: saved && typeof saved === "object" ? saved : {},
            });
        }
        catch {
            figma.ui.postMessage({ type: "settings-loaded", settings: {} });
        }
        postSelectionState();
        return;
    }
    if (msg.type === "inspect-selection") {
        postSelectionState();
        return;
    }
    if (msg.type === "save-settings") {
        try {
            await figma.clientStorage.setAsync(GOCARA_STORAGE_KEY, {
                apiBaseUrl: typeof msg.apiBaseUrl === "string" ? msg.apiBaseUrl.trim() : "",
                pluginToken: typeof msg.pluginToken === "string" ? msg.pluginToken.trim() : "",
                projectId: typeof msg.projectId === "string" ? msg.projectId.trim() : "",
            });
        }
        catch {
            // Ignore clientStorage write warning in restricted environments
        }
        return;
    }
    if (msg.type === "open-external") {
        if (isAllowedExternalUrl(msg.url)) {
            figma.openExternal(msg.url);
        }
        return;
    }
    if (msg.type === "prepare-design") {
        const check = validateSingleSelection();
        if (!check.ok) {
            figma.ui.postMessage({
                type: "prepare-error",
                message: check.message,
            });
            return;
        }
        try {
            const tree = extractNodeTreeFromRoot(check.node);
            const pngBytes = await exportFramePngBounded(check.node, tree.width, tree.height);
            const imageBase64 = encodeBytesToBase64(pngBytes);
            const payload = {
                source: "figma-plugin",
                frameName: check.node.name || "Untitled Frame",
                fileName: figma.root?.name || "Figma Design",
                ...(figma.fileKey ? { fileKey: figma.fileKey } : {}),
                pageName: figma.currentPage?.name || "Page 1",
                nodeId: check.node.id,
                width: tree.width,
                height: tree.height,
                backgroundColor: tree.backgroundColor,
                nodeTree: tree.nodes,
                imageBase64,
            };
            figma.ui.postMessage({
                type: "design-prepared",
                payload,
            });
        }
        catch (error) {
            figma.ui.postMessage({
                type: "prepare-error",
                message: error instanceof Error
                    ? error.message
                    : "Unable to prepare the selected frame for Gocara audit.",
            });
        }
    }
}
if (typeof figma !== "undefined") {
    figma.showUI(__html__, {
        width: 390,
        height: 580,
        title: "Gocara – AI UX Audit",
        themeColors: false,
    });
    figma.on("selectionchange", () => {
        postSelectionState();
    });
    figma.ui.onmessage = (message) => {
        void handleIncomingMessage(message);
    };
}
