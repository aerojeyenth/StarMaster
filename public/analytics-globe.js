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

/** Arc hub; always shown even with zero live viewers in the last 45s. */
const DUBLIN = Object.freeze({ label: "Dublin", lat: 53.3498, lng: -6.2603 });

/** Minimum pins on the globe (includes Dublin). Live viewers add or bump counts. */
const BASELINE_CITIES = Object.freeze([
  DUBLIN,
  { label: "London", lat: 51.5074, lng: -0.1278 },
  { label: "Paris", lat: 48.8566, lng: 2.3522 },
  { label: "New York", lat: 40.7128, lng: -74.006 },
  { label: "Tokyo", lat: 35.6762, lng: 139.6503 },
  { label: "Singapore", lat: 1.3521, lng: 103.8198 },
  { label: "Sydney", lat: -33.8688, lng: 151.2093 },
  { label: "Mumbai", lat: 19.076, lng: 72.8777 },
  { label: "São Paulo", lat: -23.5505, lng: -46.6333 },
  { label: "Berlin", lat: 52.52, lng: 13.405 },
  { label: "Dubai", lat: 25.2048, lng: 55.2708 },
]);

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

/** @type {number | undefined} */
let renderRafId;

/** Globe animation loop runs only while the shell is rendered (content-visibility / IO). */
let renderActive = false;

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

/** @type {[number, number, number] | null} */
let cachedAccentMarker = null;

function syncGlobeTheme() {
  globeTheme = resolvedTheme();
  cachedAccentMarker = null;
}

/** @returns {[number, number, number]} */
function accentMarkerRgb() {
  if (cachedAccentMarker) return cachedAccentMarker;
  const shell = document.querySelector(".analytics-globe-shell");
  if (!shell) return GLOBE_PALETTE[globeTheme].markerColor;
  const probe = document.createElement("span");
  probe.style.setProperty("color", "var(--accent1)");
  probe.hidden = true;
  shell.appendChild(probe);
  const m = getComputedStyle(probe).color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  probe.remove();
  if (!m) return GLOBE_PALETTE[globeTheme].markerColor;
  cachedAccentMarker = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return cachedAccentMarker;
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

/** Distinct active tabs per mock city (presence is keyed by tabId, not pageInstanceId). */
function aggregateLiveByCity(list) {
  /** @type {Map<string, { label: string; lat: number; lng: number; count: number; tabIds: Set<string> }>} */
  const out = new Map();
  for (const v of list) {
    if (!v?.label) continue;
    const tabId = typeof v.tabId === "string" && v.tabId ? v.tabId : "";
    let row = out.get(v.label);
    if (!row) {
      row = { label: v.label, lat: v.lat, lng: v.lng, count: 0, tabIds: new Set() };
      out.set(v.label, row);
    }
    if (tabId && !row.tabIds.has(tabId)) {
      row.tabIds.add(tabId);
      row.count = row.tabIds.size;
      row.lat = v.lat;
      row.lng = v.lng;
    }
  }
  return out;
}

/** Baseline hubs merged with live presence; new cities appear when viewers map there. */
function globeLabelCities(list) {
  const live = aggregateLiveByCity(list);
  /** @type {Map<string, { label: string; lat: number; lng: number; count: number }>} */
  const merged = new Map();

  for (const hub of BASELINE_CITIES) {
    const active = live.get(hub.label);
    merged.set(hub.label, {
      label: hub.label,
      lat: active ? active.lat : hub.lat,
      lng: active ? active.lng : hub.lng,
      count: active?.count ?? 0,
    });
  }

  for (const [label, active] of live) {
    if (merged.has(label)) continue;
    merged.set(label, {
      label,
      lat: active.lat,
      lng: active.lng,
      count: active.count,
    });
  }

  return [...merged.values()];
}

function markerSlug(label) {
  return (
    label
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "hub"
  );
}

function cityDisplayName(label, count = 0) {
  const base = label.toUpperCase();
  return count >= 2 ? `${base} ×${count}` : base;
}

/** Cobe’s `position:relative` host — never `.analytics-globe-shell` before init finishes. */
function globeLabelMount(canvas) {
  const parent = canvas.parentElement;
  if (!(parent instanceof HTMLElement)) return null;
  if (parent.classList.contains("analytics-globe-shell")) return null;
  return parent;
}

function removeOrphanGlobeLabels() {
  const shell = document.querySelector(".analytics-globe-shell");
  if (!(shell instanceof HTMLElement)) return;
  for (const label of shell.querySelectorAll(":scope > .analytics-globe-marker-label")) {
    label.remove();
  }
}

/**
 * @param {HTMLElement} mount Cobe’s `position:relative` host around the canvas.
 * @param {string} id
 */
function findCobeAnchor(mount, id) {
  const want = `--cobe-${id}`;
  for (const child of mount.children) {
    if (!(child instanceof HTMLDivElement)) continue;
    const anchorName = child.style.getPropertyValue("anchor-name") || child.style.anchorName;
    if (anchorName === want) return child;
  }
  return null;
}

function markerVisible(id) {
  return Boolean(
    getComputedStyle(document.documentElement).getPropertyValue(`--cobe-visible-${id}`).trim(),
  );
}

/**
 * @param {HTMLCanvasElement} canvas
 */
function syncGlobeLabels(canvas) {
  const mount = globeLabelMount(canvas);
  if (!mount) return;

  const cities = globeLabelCities(viewers);
  const keep = new Set();

  for (const v of cities) {
    const id = markerSlug(v.label);
    keep.add(id);
    let label = mount.querySelector(`.analytics-globe-marker-label[data-marker-id="${id}"]`);
    if (!(label instanceof HTMLDivElement)) {
      label = document.createElement("div");
      label.className = "analytics-globe-marker-label";
      label.dataset.markerId = id;
      label.setAttribute("aria-hidden", "true");
      mount.appendChild(label);
    }
    label.textContent = cityDisplayName(v.label, v.count);
  }

  for (const label of mount.querySelectorAll(".analytics-globe-marker-label")) {
    if (!(label instanceof HTMLElement)) continue;
    const id = label.dataset.markerId;
    if (id && !keep.has(id)) label.remove();
  }
}

/** Pin labels to Cobe’s 1×1 anchor divs (updated each frame). */
function syncGlobeLabelPositions(canvas) {
  const mount = globeLabelMount(canvas);
  if (!mount) return;

  for (const label of mount.querySelectorAll(".analytics-globe-marker-label")) {
    if (!(label instanceof HTMLElement)) continue;
    const id = label.dataset.markerId;
    if (!id) continue;
    const anchor = findCobeAnchor(mount, id);
    if (!anchor) continue;

    label.style.left = anchor.style.left;
    label.style.top = anchor.style.top;
    label.style.transform = "translate(-50%, calc(-100% - 8px))";

    const visible = markerVisible(id);
    label.style.opacity = visible ? "1" : "0";
    label.style.filter = visible ? "none" : "blur(5px)";
  }
}

function refreshGlobeLabels() {
  if (!globe) return;
  const canvas = document.getElementById("analytics-globe");
  if (canvas instanceof HTMLCanvasElement) syncGlobeLabels(canvas);
}

function markerSize(city) {
  const base = city.label === DUBLIN.label ? 0.045 : 0.038;
  const live = city.count ?? 0;
  if (live < 1) return base * 0.88;
  return base + Math.min(0.022, (live - 1) * 0.007);
}

function markersFromViewers(list) {
  const accent = accentMarkerRgb();
  return globeLabelCities(list).map((v) => ({
    location: [v.lat, v.lng],
    size: markerSize(v),
    id: markerSlug(v.label),
    color: accent,
  }));
}

function arcsToDublin(list) {
  const accent = accentMarkerRgb();
  return globeLabelCities(list)
    .filter((v) => v.label !== DUBLIN.label)
    .map((v) => ({
      from: [v.lat, v.lng],
      to: [DUBLIN.lat, DUBLIN.lng],
      id: `arc-${markerSlug(v.label)}-dublin`,
      color: accent,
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

function paintGlobeFrame(canvas, reducedMotion) {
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
    ...globePalette(),
    markerColor: accentMarkerRgb(),
    markerElevation: 0,
    markers: markersFromViewers(viewers),
    arcs: arcsToDublin(viewers),
    arcColor: accentMarkerRgb(),
    arcWidth: 0.45,
    arcHeight: 0.28,
  });
  syncGlobeLabelPositions(canvas);
}

function stopGlobeRenderLoop() {
  renderActive = false;
  if (renderRafId !== undefined) {
    cancelAnimationFrame(renderRafId);
    renderRafId = undefined;
  }
}

function startGlobeRenderLoop(canvas, reducedMotion) {
  if (renderActive) return;
  renderActive = true;
  const tick = () => {
    if (!renderActive || !globe) {
      renderRafId = undefined;
      return;
    }
    paintGlobeFrame(canvas, reducedMotion);
    renderRafId = requestAnimationFrame(tick);
  };
  renderRafId = requestAnimationFrame(tick);
}

function wireGlobeVisibilityPause(canvas, reducedMotion) {
  const shell = canvas.closest(".analytics-globe-shell");
  if (!(shell instanceof HTMLElement)) {
    startGlobeRenderLoop(canvas, reducedMotion);
    return;
  }

  const resume = () => startGlobeRenderLoop(canvas, reducedMotion);
  const pause = () => stopGlobeRenderLoop();

  if ("oncontentvisibilityautostatechange" in shell) {
    shell.addEventListener("contentvisibilityautostatechange", (event) => {
      const e = /** @type {ContentVisibilityAutoStateChangeEvent} */ (event);
      if (e.skipped) pause();
      else resume();
    });
    resume();
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (entry.isIntersecting) resume();
      else pause();
    },
    { root: null, rootMargin: "100px", threshold: 0 },
  );
  observer.observe(shell);
  resume();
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

  removeOrphanGlobeLabels();

  globe = createGlobe(canvas, {
    devicePixelRatio: dpr,
    width: logical,
    height: logical,
    phi: DEFAULT_PHI,
    theta: DEFAULT_THETA,
    scale: DEFAULT_SCALE,
    mapSamples: 16000,
    ...globePalette(),
    markerColor: accentMarkerRgb(),
    markerElevation: 0,
    markers: markersFromViewers(viewers),
    arcs: arcsToDublin(viewers),
    arcColor: accentMarkerRgb(),
    arcWidth: 0.45,
    arcHeight: 0.28,
  });

  syncGlobeLabels(canvas);
  syncGlobeLabelPositions(canvas);
  bindGlobeInteraction(canvas);
  wireGlobeTheme();
  wireGlobeZoomControls();
  wireGlobeVisibilityPause(canvas, reducedMotion);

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
      refreshGlobeLabels();
    });
    observer.observe(jsonEl, { childList: true, characterData: true, subtree: true });
  }

  document.addEventListener("datastar-signal-patch", (event) => {
    const detail = /** @type {Record<string, unknown>} */ (event.detail ?? {});
    const raw = detail._analytics_viewers_json;
    if (typeof raw !== "string") return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        viewers = parsed;
        refreshGlobeLabels();
      }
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
