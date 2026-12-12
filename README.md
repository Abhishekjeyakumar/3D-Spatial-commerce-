# ARSpace — AR 3D Product Placement E-Commerce Demo (Phase 1 + Phase 2)

Modern, mobile-first Next.js (App Router) storefront with interactive WebXR + Three.js real-world AR product placement and automatic `<model-viewer>` fallback for Scene Viewer and Apple AR Quick Look.

## Phase 2 Architecture

- **Custom WebXR AR Engine** ([ar-session-manager.ts](src/lib/webxr/ar-session-manager.ts)):
  - Requests an `immersive-ar` session with `hit-test` (required) and `dom-overlay`, `anchors`, `local-floor`, and `light-estimation` (optional with graceful fallback).
  - Performs real-time WebXR Hit Testing against real-world surfaces:
    - **Furniture** (`floor`): horizontal surfaces (`normal.y > 0.78`)
    - **Electronics** (`table`): horizontal desk/tabletop surfaces (`normal.y > 0.78`)
    - **Wall Decor** (`wall`): vertical wall surfaces (`|normal.y| < 0.38`), with explicit unsupported/unavailable guidance when vertical planes are not detected.
  - Renders a surface-aligned 3D reticle that remains hidden until a valid target surface is detected.
  - Supports **WebXR Anchors** (`XRHitTestResult.createAnchor`) when available, falling back to `local-floor` / `local` reference space when unsupported.
  - Supports **multi-product placement** in the same AR session via an in-AR product switcher drawer, tap-to-select raycasting, 1-finger move/rotate gestures, 2-finger pinch-to-scale (`0.5×`–`1.6×`) and twist rotation, reset, and remove.
- **Lazy GLB Loader & Disposal** ([model-cache.ts](src/lib/webxr/model-cache.ts)):
  - Lazy-loads GLB assets via `GLTFLoader` on demand, validates mesh geometry, normalizes models to metric dimensions (`Box3`), aligns floor/table items to `y = 0` and wall items to `z = 0`, reuses cached templates, and disposes GPU resources on session end.
- **Device Compatibility & Fallbacks** ([ar-capabilities.ts](src/lib/ar-capabilities.ts), [ARProductLauncher.tsx](src/components/ar/ARProductLauncher.tsx)):
  - **Android Chrome (WebXR + Hit Test)**: Interactive custom WebXR + Three.js AR placement.
  - **Android without WebXR Hit Test**: Automatic `<model-viewer>` Scene Viewer fallback (single-object native viewer).
  - **iOS Safari**: Preserves `<model-viewer>` Apple AR Quick Look (single-object native viewer).
  - **Desktop / Non-HTTPS**: Displays a clear unsupported-device fallback message without faking AR.

## Setup & Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Testing on an Android Phone

WebXR `immersive-ar` and camera permissions require a secure HTTPS origin (or `localhost`):

1. Ensure the phone has **Google Play Services for AR (ARCore)** and updated **Google Chrome**.
2. Expose your local port `3000` over HTTPS (for example, `ngrok http 3000`, Cloudflare Tunnel `cloudflared tunnel --url http://localhost:3000`, or Chrome USB port forwarding `chrome://inspect/#devices` forwarding `localhost:3000`).
3. Open the HTTPS / forwarded `localhost:3000` URL in Android Chrome and tap **View in Your Space** on any product.
