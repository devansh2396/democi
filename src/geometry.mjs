/**
 * Deterministic viewport, bounding-box clamping, spotlight zoom, and tooltip placement helpers.
 */

export function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}

/**
 * Normalize and clamp a DOM bounding box strictly within the captured viewport bounds.
 * @param {{ x: number, y: number, width: number, height: number } | null | undefined} box
 * @param {{ width: number, height: number }} viewport
 * @param {{ zoom?: number, placement?: string }} [options]
 */
export function clampViewportBox(box, viewport, options = {}) {
  const vw = Math.max(1, Number(viewport?.width) || 1280);
  const vh = Math.max(1, Number(viewport?.height) || 800);

  if (!box || box.width <= 0 || box.height <= 0) {
    return {
      x: Math.round(vw * 0.1),
      y: Math.round(vh * 0.1),
      width: Math.round(vw * 0.8),
      height: Math.round(vh * 0.8),
      cx: vw / 2,
      cy: vh / 2,
      normX: 0.1,
      normY: 0.1,
      normW: 0.8,
      normH: 0.8,
      normCx: 0.5,
      normCy: 0.5,
      zoom: 1,
      placement: options.placement || 'bottom',
      hasTargetBox: false,
    };
  }

  const x1 = clampNumber(box.x, 0, vw - 2);
  const y1 = clampNumber(box.y, 0, vh - 2);
  const x2 = clampNumber(box.x + box.width, x1 + 2, vw);
  const y2 = clampNumber(box.y + box.height, y1 + 2, vh);

  const width = x2 - x1;
  const height = y2 - y1;
  const cx = x1 + width / 2;
  const cy = y1 + height / 2;

  const zoom = computeSpotlightZoom({ x: x1, y: y1, width, height }, { width: vw, height: vh }, options.zoom);
  const placement = pickTooltipPlacement({ x: x1, y: y1, width, height, cy }, { width: vw, height: vh }, options.placement);

  return {
    x: Math.round(x1 * 100) / 100,
    y: Math.round(y1 * 100) / 100,
    width: Math.round(width * 100) / 100,
    height: Math.round(height * 100) / 100,
    cx: Math.round(cx * 100) / 100,
    cy: Math.round(cy * 100) / 100,
    normX: x1 / vw,
    normY: y1 / vh,
    normW: width / vw,
    normH: height / vh,
    normCx: cx / vw,
    normCy: cy / vh,
    zoom,
    placement,
    hasTargetBox: true,
  };
}

/**
 * Compute deterministic zoom scale so a spotlight target occupies comfortable visual real estate without clipping.
 */
export function computeSpotlightZoom(box, viewport, requestedZoom) {
  if (typeof requestedZoom === 'number' && Number.isFinite(requestedZoom)) {
    return Math.round(clampNumber(requestedZoom, 1, 2.2) * 100) / 100;
  }
  const vw = Math.max(1, viewport?.width || 1280);
  const vh = Math.max(1, viewport?.height || 800);
  const ratioW = (vw * 0.42) / Math.max(24, box?.width || vw);
  const ratioH = (vh * 0.42) / Math.max(24, box?.height || vh);
  const candidate = Math.min(ratioW, ratioH, 1.85);
  return Math.round(clampNumber(candidate, 1.15, 1.85) * 100) / 100;
}

/**
 * Pick tooltip card side so it stays clear of the spotlight cutout.
 */
export function pickTooltipPlacement(box, viewport, preferred) {
  if (preferred && ['top', 'bottom', 'left', 'right', 'auto'].includes(preferred) && preferred !== 'auto') {
    return preferred;
  }
  const vh = Math.max(1, viewport?.height || 800);
  const vw = Math.max(1, viewport?.width || 1280);
  const spaceBottom = vh - (box.y + box.height);
  const spaceTop = box.y;
  if (spaceBottom >= 170) return 'bottom';
  if (spaceTop >= 170) return 'top';
  if (vw - (box.x + box.width) >= 320) return 'right';
  if (box.x >= 320) return 'left';
  return box.cy > vh / 2 ? 'top' : 'bottom';
}

/**
 * Compute clamped normalized pan window origin [ox, oy] for scale >= 1 without exposing out-of-frame borders.
 */
export function computeZoomWindowOrigin(normCx, normCy, scale) {
  const safeScale = clampNumber(scale, 1, 3);
  const viewFrac = 1 / safeScale;
  const maxOrigin = Math.max(0, 1 - viewFrac);
  return {
    scale: safeScale,
    ox: clampNumber(normCx - viewFrac / 2, 0, maxOrigin),
    oy: clampNumber(normCy - viewFrac / 2, 0, maxOrigin),
  };
}
