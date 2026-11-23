import createGlobe from "./vendor/cobe.mjs";

/** @typedef {{ lat: number; lng: number; label?: string }} Viewer */

/** @type {Viewer[]} */
let viewers = [];

/** @type {ReturnType<typeof createGlobe> | null} */
let globe = null;

/** @type {number} */
let phi = 0;

/** @type {number} */
let theta = 0.28;

/** @type {number} */
let scale = 1;

const THETA_MIN = -0.55;
const THETA_MAX = 0.55;
const DRAG_SENSITIVITY = 0.004;
const SCALE_MIN = 0.55;
const SCALE_MAX = 2.75;
const SCALE_WHEEL = 0.085;
const SCALE_STEP = 0.15;
const DEFAULT_PHI = 0;
const DEFAULT_THETA = 0.28;
const DEFAULT_SCALE = 1;

/** @type {boolean} */
let dragging = false;

/** @type {number | null} */
let activePointer = null;

/** @type {number} */
let lastPointerX = 0;

/** @type {number} */
let lastPointerY = 0;

/** Pause idle spin while the user is interacting (drag or recent release). */
let userHoldingSpin = false;

/** @type {ReturnType<typeof setTimeout> | undefined} */
let resumeSpinTimer;

/** @type {"light" | "dark"} */
let globeTheme = "dark";

const THEME_STORAGE_KEY = "starmaster_theme";

/** @type {Record<"light" | "dark", { dark: number; diffuse: number; mapBrightness: number; baseColor: [number, number, number]; markerColor: [number, number, number]; glowColor: [number, number, number] }>} */
/** RGB 0–1 sampled from `--surface` so Cobe’s rim glow blends into the panel. */
const GLOBE_PALETTE = {
  dark: {
    dark: 0.12,
    diffuse: 1.2,
    mapBrightness: 6,
    baseColor: [0.72, 0.74, 0.78],
    markerColor: [0.23, 0.51, 0.96],
    glowColor: [0.078, 0.078, 0.09],
  },
  light: {
    dark: 0,
    diffuse: 1.2,
    mapBrightness: 6,
    baseColor: [0.88, 0.89, 0.91],
    markerColor: [0.23, 0.51, 0.96],
    glowColor: [1, 1, 1],
  },
};

/** Prefer live surface color so the atmospheric pass doesn’t read as a halo. */
function glowFromPanel() {
  const shell = document.querySelector(".analytics-globe-glow");
  if (!(shell instanceof HTMLElement)) return null;
  const rgb = getComputedStyle(shell).backgroundColor;
  const m = rgb.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
}

function resolvedTheme() {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* private mode */
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  const content = meta?.getAttribute("content");
  if (content === "light" || content === "dark") return content;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function syncGlobeTheme() {
  globeTheme = resolvedTheme();
}

function globePalette() {
  const base = GLOBE_PALETTE[globeTheme];
  const liveGlow = glowFromPanel();
  if (!liveGlow) return base;
  return { ...base, glowColor: liveGlow };
}

function wireGlobeTheme() {
  syncGlobeTheme();

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    new MutationObserver(syncGlobeTheme).observe(meta, {
      attributes: true,
      attributeFilter: ["content"],
    });
  }

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncGlobeTheme);
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_STORAGE_KEY) syncGlobeTheme();
  });
}

function clampTheta(value) {
  return Math.min(THETA_MAX, Math.max(THETA_MIN, value));
}

function clampScale(value) {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, value));
}

/** @param {number} next */
function setScale(next) {
  scale = clampScale(next);
  syncZoomLabel();
}

function syncZoomLabel() {
  const el = document.getElementById("analytics-globe-zoom-level");
  if (!el) return;
  el.textContent = `${Math.round(scale * 100)}%`;
}

function resetGlobeView() {
  phi = DEFAULT_PHI;
  theta = DEFAULT_THETA;
  scale = DEFAULT_SCALE;
  syncZoomLabel();
  holdIdleSpin();
  scheduleResumeIdleSpin();
}

function wireGlobeZoomControls() {
  const panel = document.querySelector(".analytics-playground");
  if (!panel) return;

  panel.addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-globe-zoom]") : null;
    if (!(btn instanceof HTMLButtonElement)) return;
    const action = btn.dataset.globeZoom;
    holdIdleSpin();
    if (action === "in") setScale(scale + SCALE_STEP);
    else if (action === "out") setScale(scale - SCALE_STEP);
    else if (action === "reset") resetGlobeView();
    else return;
    scheduleResumeIdleSpin();
  });
}

function readViewersFromDom() {
  const el = document.getElementById("analytics-viewers-json");
  if (!el?.textContent) return [];
  try {
    const parsed = JSON.parse(el.textContent);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function markersFromViewers(list) {
  return list.map((v) => ({
    location: [v.lat, v.lng],
    size: 0.06,
  }));
}

function globeDpr() {
  return Math.min(2, window.devicePixelRatio || 1);
}

/** CSS pixel edge length of the visible canvas square. */
function globeCssSize(canvas) {
  const w = canvas.clientWidth;
  if (w > 0) return Math.round(w);
  return 256;
}

/**
 * Cobe `width`/`height` opts (see cobe README): ~CSS size × devicePixelRatio,
 * then cobe multiplies by DPR again for the WebGL backing store.
 */
function globeLogicalSize(canvas) {
  return Math.round(globeCssSize(canvas) * globeDpr());
}

function scheduleResumeIdleSpin() {
  if (resumeSpinTimer !== undefined) clearTimeout(resumeSpinTimer);
  resumeSpinTimer = setTimeout(() => {
    userHoldingSpin = false;
    resumeSpinTimer = undefined;
  }, 2800);
}

function holdIdleSpin() {
  userHoldingSpin = true;
  if (resumeSpinTimer !== undefined) {
    clearTimeout(resumeSpinTimer);
    resumeSpinTimer = undefined;
  }
}

/**
 * @param {HTMLCanvasElement} canvas
 */
function bindGlobeInteraction(canvas) {
  canvas.tabIndex = 0;

  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    holdIdleSpin();
    dragging = true;
    activePointer = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("is-dragging");
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== activePointer) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    phi += dx * DRAG_SENSITIVITY;
    theta = clampTheta(theta + dy * DRAG_SENSITIVITY);
  });

  const endDrag = (e) => {
    if (!dragging || e.pointerId !== activePointer) return;
    dragging = false;
    activePointer = null;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    canvas.classList.remove("is-dragging");
    scheduleResumeIdleSpin();
  };

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      holdIdleSpin();
      const delta = e.deltaY > 0 ? -SCALE_WHEEL : SCALE_WHEEL;
      setScale(scale + delta * (e.deltaMode === 1 ? 2.5 : 1));
      scheduleResumeIdleSpin();
    },
    { passive: false },
  );

  canvas.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 0.06 : 0.025;
    let changed = false;
    switch (e.key) {
      case "ArrowLeft":
        phi -= step;
        changed = true;
        break;
      case "ArrowRight":
        phi += step;
        changed = true;
        break;
      case "ArrowUp":
        theta = clampTheta(theta - step);
        changed = true;
        break;
      case "ArrowDown":
        theta = clampTheta(theta + step);
        changed = true;
        break;
      case "+":
      case "=":
        setScale(scale + SCALE_STEP);
        changed = true;
        break;
      case "-":
      case "_":
        setScale(scale - SCALE_STEP);
        changed = true;
        break;
      case "0":
        resetGlobeView();
        changed = true;
        break;
      default:
        break;
    }
    if (!changed) return;
    e.preventDefault();
    holdIdleSpin();
    scheduleResumeIdleSpin();
  });
}

function startGlobe() {
  const canvas = document.getElementById("analytics-globe");
  if (!(canvas instanceof HTMLCanvasElement)) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = globeDpr();
  const logical = globeLogicalSize(canvas);

  phi = DEFAULT_PHI;
  theta = DEFAULT_THETA;
  scale = DEFAULT_SCALE;
  syncGlobeTheme();
  syncZoomLabel();

  globe = createGlobe(canvas, {
    devicePixelRatio: dpr,
    width: logical,
    height: logical,
    phi: DEFAULT_PHI,
    theta: DEFAULT_THETA,
    scale: DEFAULT_SCALE,
    mapSamples: 16000,
    ...globePalette(),
    markers: markersFromViewers(viewers),
  });

  bindGlobeInteraction(canvas);
  wireGlobeTheme();
  wireGlobeZoomControls();

  const renderFrame = () => {
    if (!globe) return;
    if (!reducedMotion && !dragging && !userHoldingSpin) {
      phi += 0.004;
    }
    globe.update({
      phi,
      theta,
      scale,
      width: globeLogicalSize(canvas),
      height: globeLogicalSize(canvas),
      markers: markersFromViewers(viewers),
      ...globePalette(),
    });
    requestAnimationFrame(renderFrame);
  };
  requestAnimationFrame(renderFrame);

  const ro = new ResizeObserver(() => {
    globe?.update({
      width: globeLogicalSize(canvas),
      height: globeLogicalSize(canvas),
    });
  });
  ro.observe(canvas);
}

function wireViewerSync() {
  viewers = readViewersFromDom();
  const jsonEl = document.getElementById("analytics-viewers-json");
  if (jsonEl) {
    const observer = new MutationObserver(() => {
      viewers = readViewersFromDom();
    });
    observer.observe(jsonEl, { childList: true, characterData: true, subtree: true });
  }

  document.addEventListener("datastar-signal-patch", (event) => {
    const detail = /** @type {Record<string, unknown>} */ (event.detail ?? {});
    const raw = detail.analytics_viewers_json;
    if (typeof raw !== "string") return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) viewers = parsed;
    } catch {
      /* ignore */
    }
  });
}

wireViewerSync();

// Wait for layout so clientWidth and the cobe host square are settled.
requestAnimationFrame(() => {
  requestAnimationFrame(startGlobe);
});
