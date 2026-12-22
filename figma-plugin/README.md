# Gocara – AI UX Audit Figma Plugin

Send any selected Figma frame (full layer structure + rendered PNG preview) directly into Gocara's canonical UI/UX audit pipeline without requiring manual image export.

## Directory Contents

- `manifest.json` — Figma plugin manifest (`Gocara – AI UX Audit`) with narrow allowed domains (`https://www.gocaradesign.in`, `https://gocaradesign.in`, `https://gocara-pi.vercel.app`, and `http://localhost:3000` for dev)
- `code.ts` / `code.js` — Figma sandbox script that validates selection, extracts relative frame geometry + styles + typography + fills into Gocara's `nodeTree`, and exports a bounded PNG image
- `ui.html` — Plugin UI panel showing selection state, connection settings, progress (`Ready` → `Preparing design…` → `Sending to Gocara…` → `Audit ready`), and one-click **Open Gocara Audit** launch
- `figma.d.ts` & `tsconfig.json` — Isolated TypeScript configuration for building `code.js`

## Build Plugin Script

From the Gocara repository root (`D:\gocara`):

```bash
npm run figma-plugin:build
```

This compiles `figma-plugin/code.ts` into `figma-plugin/code.js`.

## Test Locally with Figma Desktop

1. Start Gocara locally (`npm run dev` on `http://localhost:3000`) and sign in to your Gocara account.
2. Open any Gocara project → **Add a design to audit** → **Use Gocara Figma Plugin** → click **Generate Plugin Token** and **Copy Token**.
3. Open **Figma Desktop** and open a design file.
4. Go to **Plugins → Development → Import plugin from manifest…** and select:
   `D:\gocara\figma-plugin\manifest.json`
5. Select any frame (at least `10×10px`) on the Figma canvas and launch **Gocara – AI UX Audit**.
6. In the plugin's **Connection** settings:
   - Choose **Local Development (`http://localhost:3000`)**
   - Paste your **Gocara Plugin Token**
   - (Optional) Enter a specific **Target Project ID**, or leave empty to create a new project named after your frame
7. Click **Send to Gocara Audit**.
8. Wait for **Audit ready** (`Design sent to Gocara successfully.`) and click **Open Gocara Audit**.

## Switch Between Local and Production (`https://www.gocaradesign.in`)

- In the plugin **Connection** panel, select **Production (`www.gocaradesign.in`)**.
- Generate a matching **Plugin Token** while signed in on that environment (`https://www.gocaradesign.in`) and paste it into the plugin.

## Troubleshooting

- **"Select a frame in Figma to continue."** — Make sure exactly 1 frame/component (`>= 10×10px`) is selected on the active Figma page.
- **"Invalid or expired Gocara plugin token"** — Tokens are signed per environment (`AUTH_SECRET` / `SESSION_SECRET`). Generate a fresh token from the same Gocara environment you selected in the plugin dropdown.
- **"Connection failed"** — Verify `npm run dev` is running if targeting `http://localhost:3000`, or check internet connectivity for `https://www.gocaradesign.in`.
- **"Rendered frame PNG exceeds..."** — The plugin automatically retries large frames at `1x` or `1280px` width; if a single frame still exceeds 5.5 MB, simplify heavy embedded bitmaps or select a sub-frame.
