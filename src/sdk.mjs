import fs from 'node:fs/promises';
import path from 'node:path';
import { clampViewportBox } from './geometry.mjs';
import { buildInteractiveTour } from './player-builder.mjs';
import { buildDocsMarkdown } from './docs-builder.mjs';
import { buildAutoZoomVideo } from './video-builder.mjs';

function padStepIndex(n) {
  return String(n).padStart(2, '0');
}

function slugifyId(input, fallback) {
  const clean = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

/**
 * Apply temporary visual redaction overlays over sensitive selectors during capture.
 */
async function applyMasks(page, maskSelectors) {
  const list = Array.isArray(maskSelectors) ? maskSelectors : maskSelectors ? [maskSelectors] : [];
  if (list.length === 0) return async () => {};

  await page.evaluate((selectors) => {
    const overlays = [];
    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const overlay = document.createElement('div');
        overlay.setAttribute('data-democi-mask', 'true');
        overlay.style.position = 'fixed';
        overlay.style.left = `${rect.left}px`;
        overlay.style.top = `${rect.top}px`;
        overlay.style.width = `${rect.width}px`;
        overlay.style.height = `${rect.height}px`;
        overlay.style.borderRadius = '6px';
        overlay.style.background = 'repeating-linear-gradient(135deg, #0f172a 0 8px, #1e293b 8px 16px)';
        overlay.style.border = '1px solid rgba(148, 163, 184, 0.35)';
        overlay.style.zIndex = '2147483647';
        overlay.style.pointerEvents = 'none';
        document.body.appendChild(overlay);
        overlays.push(overlay);
      }
    }
    window.__demociMaskOverlays = overlays;
  }, list);

  return async () => {
    await page.evaluate(() => {
      const overlays = window.__demociMaskOverlays || [];
      for (const node of overlays) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
      }
      window.__demociMaskOverlays = [];
    });
  };
}

/**
 * Navigate to a page and settle on load plus a non-fatal network-idle window.
 * Prevents modern Next.js prefetching or analytics beacons from timing out capture.
 */
export async function navigateAndSettle(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
}

/**
 * Execute an optional Playwright interaction defined for a demo step.
 */
async function executeStepAction(page, stepConfig, locator) {
  const action = stepConfig.action;
  if (!action || action === 'none' || action === 'observe') return;

  if (action === 'goto' && stepConfig.url) {
    await navigateAndSettle(page, stepConfig.url);
    return;
  }
  if (action === 'waitFor' && stepConfig.waitMs) {
    await page.waitForTimeout(Number(stepConfig.waitMs));
    return;
  }
  if (!locator) {
    throw new Error(`DemoCI step "${stepConfig.title}" specifies action "${action}" without a valid selector.`);
  }

  if (action === 'click') {
    await locator.click();
  } else if (action === 'hover') {
    await locator.hover();
  } else if (action === 'fill') {
    await locator.fill(String(stepConfig.value ?? ''));
  } else if (action === 'press') {
    await locator.press(String(stepConfig.value ?? 'Enter'));
  } else {
    throw new Error(`Unsupported DemoCI step action: ${action}`);
  }

  if (stepConfig.waitMs) {
    await page.waitForTimeout(Number(stepConfig.waitMs));
  }
}

/**
 * Create a DemoCI recorder that integrates directly into Playwright tests or powers declarative specs.
 */
export function createDemoRecorder(options = {}) {
  const name = String(options.name || 'Interactive Product Demo');
  const description = String(options.description || 'Auto-generated from live browser execution via DemoCI.');
  const outDir = path.resolve(options.outDir || 'democi-out');
  const viewport = {
    width: Number(options.viewport?.width) || 1280,
    height: Number(options.viewport?.height) || 800,
  };
  const hideWatermark = Boolean(options.hideWatermark);
  const cta = options.cta && typeof options.cta === 'object' ? {
    label: String(options.cta.label || 'Start Free Trial'),
    url: String(options.cta.url || 'https://devansh2396.github.io/democi/'),
    captureEmail: Boolean(options.cta.captureEmail),
    webhookUrl: options.cta.webhookUrl ? String(options.cta.webhookUrl) : null,
  } : null;

  const steps = [];
  let dirReady = false;

  async function ensureDirs() {
    if (dirReady) return;
    await fs.mkdir(path.join(outDir, 'screenshots'), { recursive: true });
    dirReady = true;
  }

  /**
   * Capture a deterministic step from a live Playwright Page, recording exact selector geometry and masked PNG.
   */
  async function step(page, stepConfig = {}) {
    await ensureDirs();
    const index = steps.length + 1;
    const id = slugifyId(stepConfig.id || stepConfig.title, `step-${padStepIndex(index)}`);
    const title = String(stepConfig.title || `Step ${index}`);
    const stepDescription = String(stepConfig.description || '');
    const captureTiming = stepConfig.captureTiming === 'after' ? 'after' : 'before';

    if (stepConfig.waitForSelector) {
      await page.locator(stepConfig.waitForSelector).first().waitFor({ state: 'visible', timeout: 15000 });
    }

    const locator = stepConfig.selector ? page.locator(stepConfig.selector).first() : null;
    if (locator) {
      await locator.waitFor({ state: 'visible', timeout: 15000 });
      await locator.scrollIntoViewIfNeeded();
    }

    let rawBox = locator ? await locator.boundingBox() : null;
    const filename = `step-${padStepIndex(index)}-${id}.png`;
    const relScreenshotPath = path.posix.join('screenshots', filename);
    const absScreenshotPath = path.join(outDir, 'screenshots', filename);

    if (captureTiming === 'after') {
      await executeStepAction(page, stepConfig, locator);
      if (locator && await locator.isVisible().catch(() => false)) {
        rawBox = await locator.boundingBox();
      }
    }

    const pageViewport = page.viewportSize() || viewport;
    const removeMasks = await applyMasks(page, stepConfig.mask);
    try {
      await page.screenshot({ path: absScreenshotPath, fullPage: false });
    } finally {
      await removeMasks();
    }

    if (captureTiming === 'before') {
      await executeStepAction(page, stepConfig, locator);
    }

    const geometry = clampViewportBox(rawBox, pageViewport, {
      zoom: stepConfig.zoom,
      placement: stepConfig.placement,
    });

    const record = {
      index,
      id,
      title,
      description: stepDescription,
      selector: stepConfig.selector || null,
      action: stepConfig.action || 'observe',
      url: page.url(),
      screenshot: relScreenshotPath,
      viewport: pageViewport,
      box: geometry,
    };

    steps.push(record);
    return record;
  }

  /**
   * Persist manifest.json and emit the interactive HTML tour, Markdown docs guide, and auto-zoom MP4 video.
   */
  async function finalize(finalizeOpts = {}) {
    await ensureDirs();
    const manifest = {
      schemaVersion: '1.0',
      generator: 'democi@0.2.0',
      name,
      description,
      generatedAt: new Date().toISOString(),
      viewport,
      hideWatermark,
      cta,
      steps,
    };

    const manifestPath = path.join(outDir, 'manifest.json');
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');

    const outputs = { manifestPath, stepsCount: steps.length };

    if (!finalizeOpts.skipTour) {
      outputs.tour = await buildInteractiveTour(manifest, outDir);
    }
    if (!finalizeOpts.skipDocs) {
      outputs.docs = await buildDocsMarkdown(manifest, outDir);
    }
    if (!finalizeOpts.skipVideo) {
      outputs.video = await buildAutoZoomVideo(manifest, outDir);
    }

    return { manifest, outputs };
  }

  return {
    outDir,
    step,
    finalize,
    getSteps: () => [...steps],
  };
}
