import createGlobe from "/vendor/cobe.mjs";

/** @typedef {{ lat: number; lng: number; label?: string }} Viewer */

/** @type {Viewer[]} */
let viewers = [];

/** @type {ReturnType<typeof createGlobe> | null} */
let globe = null;

/** @type {number} */
let phi = 0;

/** @type {number} */
let theta = 0.28;

const THETA_MIN = -0.55;
const THETA_MAX = 0.55;
const DRAG_SENSITIVITY = 0.004;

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
const GLOBE_PALETTE = {
  dark: {
    dark: 0.15,
    diffuse: 1.25,
    mapBrightness: 5.5,
    baseColor: [0.25, 0.28, 0.32],
    markerColor: [0.95, 0.45, 0.25],
    glowColor: [0.12, 0.14, 0.18],
  },
  light: {
    dark: 0,
    diffuse: 1.35,
    mapBrightness: 6.75,
    baseColor: [0.84, 0.87, 0.91],
    markerColor: [0.88, 0.38, 0.14],
    glowColor: [0.95, 0.96, 0.99],
  },
};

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
  return GLOBE_PALETTE[globeTheme];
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
    size: 0.05,
  }));
}

function globeDpr() {
  return Math.min(2, window.devicePixelRatio || 1);
}

/** CSS pixel edge length of the visible canvas square. */
function globeCssSize(canvas) {
  const w = canvas.clientWidth;
  if (w > 0) return Math.round(w);
  return 352;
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

  phi = 0;
  theta = 0.28;
  syncGlobeTheme();

  globe = createGlobe(canvas, {
    devicePixelRatio: dpr,
    width: logical,
    height: logical,
    phi: 0,
    theta,
    mapSamples: 14000,
    ...globePalette(),
    markers: markersFromViewers(viewers),
  });

  bindGlobeInteraction(canvas);
  wireGlobeTheme();

  const renderFrame = () => {
    if (!globe) return;
    if (!reducedMotion && !dragging && !userHoldingSpin) {
      phi += 0.004;
    }
    globe.update({
      phi,
      theta,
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