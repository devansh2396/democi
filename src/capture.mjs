import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { chromium } from 'playwright';
import YAML from 'yaml';
import { createDemoRecorder, navigateAndSettle } from './sdk.mjs';

function expandEnvVars(value, headerName) {
  return String(value).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, varName) => {
    const envVal = process.env[varName];
    if (envVal === undefined || envVal === '') {
      throw new Error(
        `Environment variable "${varName}" referenced in auth.extraHTTPHeaders["${headerName}"] is not set.`,
      );
    }
    return envVal;
  });
}

function resolveExtraHeaders(rawHeaders) {
  if (!rawHeaders || typeof rawHeaders !== 'object') return undefined;
  const resolved = {};
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (val === undefined || val === null) continue;
    resolved[key] = expandEnvVars(val, key);
  }
  return Object.keys(resolved).length > 0 ? resolved : undefined;
}

function resolveStorageState(optState, specState) {
  const chosen = optState ?? specState;
  if (chosen) {
    return typeof chosen === 'string' ? path.resolve(chosen) : chosen;
  }
  const b64 = process.env.DEMOCI_STORAGE_STATE_B64;
  if (b64 && b64.trim() !== '') {
    try {
      const decoded = Buffer.from(b64.trim(), 'base64').toString('utf-8');
      const parsed = JSON.parse(decoded);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Decoded payload must be a JSON object');
      }
      return parsed;
    } catch {
      throw new Error('Invalid DEMOCI_STORAGE_STATE_B64: expected base64-encoded Playwright storageState JSON.');
    }
  }
  return undefined;
}

async function attachMockRoutes(target, routes) {
  if (!Array.isArray(routes) || routes.length === 0) return;
  const prepared = await Promise.all(
    routes.map(async (r) => {
      let body = '';
      let contentType = r.contentType;
      if (r.bodyFile) {
        body = await fs.readFile(r.bodyFile);
        if (!contentType && r.bodyFile.endsWith('.json')) {
          contentType = 'application/json';
        }
      } else if (r.body !== undefined && r.body !== null) {
        if (typeof r.body === 'object') {
          body = JSON.stringify(r.body);
          if (!contentType) contentType = 'application/json';
        } else {
          body = String(r.body);
        }
      }
      return {
        url: r.url,
        status: Number.isFinite(r.status) ? r.status : 200,
        contentType,
        headers: r.headers,
        body,
      };
    }),
  );

  for (const r of prepared) {
    await target.route(r.url, async (route) => {
      const fulfillOpts = { status: r.status, body: r.body };
      if (r.contentType) fulfillOpts.contentType = r.contentType;
      if (r.headers) fulfillOpts.headers = r.headers;
      await route.fulfill(fulfillOpts);
    });
  }
}

/**
 * Parse and validate a DemoCI YAML file or plain object spec.
 * @param {string | object} specPathOrObj
 */
export async function parseDemoSpec(specPathOrObj) {
  let rawSpec;
  let specDir = process.cwd();
  if (typeof specPathOrObj === 'string') {
    const resolved = path.resolve(specPathOrObj);
    specDir = path.dirname(resolved);
    const contents = await fs.readFile(resolved, 'utf-8');
    rawSpec = YAML.parse(contents);
  } else if (specPathOrObj && typeof specPathOrObj === 'object') {
    rawSpec = specPathOrObj;
  } else {
    throw new Error('DemoCI spec must be a file path to democi.yml or a configuration object.');
  }

  if (!rawSpec || typeof rawSpec !== 'object') {
    throw new Error('Parsed DemoCI spec is empty or invalid YAML.');
  }
  if (!rawSpec.baseUrl || typeof rawSpec.baseUrl !== 'string') {
    throw new Error('DemoCI spec requires a string "baseUrl" field.');
  }
  if (!Array.isArray(rawSpec.steps) || rawSpec.steps.length === 0) {
    throw new Error('DemoCI spec requires a non-empty "steps" array.');
  }

  const auth = rawSpec.auth && typeof rawSpec.auth === 'object'
    ? {
        storageState:
          typeof rawSpec.auth.storageState === 'string'
            ? path.resolve(specDir, rawSpec.auth.storageState)
            : rawSpec.auth.storageState && typeof rawSpec.auth.storageState === 'object'
              ? rawSpec.auth.storageState
              : undefined,
        cdpUrl: rawSpec.auth.cdpUrl ? String(rawSpec.auth.cdpUrl) : undefined,
        extraHTTPHeaders:
          rawSpec.auth.extraHTTPHeaders && typeof rawSpec.auth.extraHTTPHeaders === 'object'
            ? { ...rawSpec.auth.extraHTTPHeaders }
            : undefined,
      }
    : null;

  const routes = Array.isArray(rawSpec.routes)
    ? rawSpec.routes.map((r, idx) => {
        if (!r || typeof r !== 'object' || !r.url || typeof r.url !== 'string') {
          throw new Error(`DemoCI route #${idx + 1} requires a string "url" pattern.`);
        }
        return {
          url: r.url,
          status: r.status !== undefined ? Number(r.status) : 200,
          contentType: r.contentType ? String(r.contentType) : undefined,
          body: r.body,
          bodyFile: r.bodyFile ? path.resolve(specDir, String(r.bodyFile)) : undefined,
          headers: r.headers && typeof r.headers === 'object' ? { ...r.headers } : undefined,
        };
      })
    : [];

  return {
    name: String(rawSpec.name || 'Product Tour'),
    description: String(rawSpec.description || 'Auto-updating interactive tour generated by DemoCI.'),
    baseUrl: rawSpec.baseUrl.replace(/\/+$/, ''),
    hideWatermark: Boolean(rawSpec.hideWatermark),
    viewport: {
      width: Number(rawSpec.viewport?.width) || 1280,
      height: Number(rawSpec.viewport?.height) || 800,
      deviceScaleFactor: Number(rawSpec.viewport?.deviceScaleFactor) || 2,
    },
    cta: rawSpec.cta || null,
    auth,
    routes,
    steps: rawSpec.steps.map((s, idx) => {
      if (!s || typeof s !== 'object') {
        throw new Error(`DemoCI step #${idx + 1} must be an object.`);
      }
      return { ...s };
    }),
  };
}

function resolveTargetUrl(baseUrl, stepPath) {
  if (!stepPath) return baseUrl;
  if (/^https?:\/\//i.test(stepPath)) return stepPath;
  return `${baseUrl}${stepPath.startsWith('/') ? '' : '/'}${stepPath}`;
}

/**
 * Launch a headed browser so a human clears OAuth/SSO/2FA once, then persist Playwright storageState JSON.
 */
export async function saveAuthState(options = {}) {
  const { url, outPath = 'auth.json', headless = false, waitForReady } = options;
  if (!url || typeof url !== 'string') {
    throw new Error('saveAuthState requires a target "url".');
  }
  const resolvedOut = path.resolve(outPath);
  await fs.mkdir(path.dirname(resolvedOut), { recursive: true });

  const browser = await chromium.launch({ headless });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await navigateAndSettle(page, url);

    if (typeof waitForReady === 'function') {
      await waitForReady(page, context);
    } else {
      const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
      try {
        await rl.question(
          `Complete login/OAuth/2FA for ${url} in the browser window, then press Enter to save auth state to ${resolvedOut}... `,
        );
      } finally {
        rl.close();
      }
    }

    await context.storageState({ path: resolvedOut });
    return { ok: true, outPath: resolvedOut, url: page.url() };
  } finally {
    await browser.close();
  }
}

/**
 * Execute a declarative DemoCI YAML spec or object in real Chromium (standard CI, storageState, or CDP) and build all outputs.
 */
export async function runDemoSpec(specPathOrObj, options = {}) {
  const spec = await parseDemoSpec(specPathOrObj);
  const outDir = path.resolve(options.outDir || 'democi-out');

  const recorder = createDemoRecorder({
    name: spec.name,
    description: spec.description,
    outDir,
    viewport: { width: spec.viewport.width, height: spec.viewport.height },
    hideWatermark: spec.hideWatermark,
    cta: spec.cta,
  });

  const cdpUrl = options.cdpUrl || spec.auth?.cdpUrl;
  const extraHTTPHeaders = resolveExtraHeaders({
    ...(spec.auth?.extraHTTPHeaders || {}),
    ...(options.extraHTTPHeaders || {}),
  });
  const storageState = cdpUrl ? undefined : resolveStorageState(options.storageState, spec.auth?.storageState);

  if (cdpUrl) {
    const browser = await chromium.connectOverCDP(cdpUrl);
    let page = null;
    try {
      const context =
        browser.contexts()[0] ||
        (await browser.newContext({
          viewport: { width: spec.viewport.width, height: spec.viewport.height },
          deviceScaleFactor: spec.viewport.deviceScaleFactor,
        }));
      page = await context.newPage();
      await page.setViewportSize({ width: spec.viewport.width, height: spec.viewport.height });
      if (extraHTTPHeaders) {
        await page.setExtraHTTPHeaders(extraHTTPHeaders);
      }
      await attachMockRoutes(page, spec.routes);

      await navigateAndSettle(page, spec.baseUrl);
      for (const rawStep of spec.steps) {
        if (rawStep.url && rawStep.action !== 'goto') {
          await navigateAndSettle(page, resolveTargetUrl(spec.baseUrl, rawStep.url));
        }
        const normalizedStep =
          rawStep.action === 'goto' && rawStep.url
            ? { ...rawStep, url: resolveTargetUrl(spec.baseUrl, rawStep.url) }
            : rawStep;
        await recorder.step(page, normalizedStep);
      }
    } finally {
      if (page) {
        await page.close().catch(() => {});
      }
      await browser.close().catch(() => {});
    }
  } else {
    const browser = await chromium.launch({ headless: true });
    try {
      const contextOpts = {
        viewport: { width: spec.viewport.width, height: spec.viewport.height },
        deviceScaleFactor: spec.viewport.deviceScaleFactor,
      };
      if (storageState !== undefined) contextOpts.storageState = storageState;
      if (extraHTTPHeaders !== undefined) contextOpts.extraHTTPHeaders = extraHTTPHeaders;

      const context = await browser.newContext(contextOpts);
      await attachMockRoutes(context, spec.routes);
      const page = await context.newPage();

      await navigateAndSettle(page, spec.baseUrl);
      for (const rawStep of spec.steps) {
        if (rawStep.url && rawStep.action !== 'goto') {
          await navigateAndSettle(page, resolveTargetUrl(spec.baseUrl, rawStep.url));
        }
        const normalizedStep =
          rawStep.action === 'goto' && rawStep.url
            ? { ...rawStep, url: resolveTargetUrl(spec.baseUrl, rawStep.url) }
            : rawStep;
        await recorder.step(page, normalizedStep);
      }
    } finally {
      await browser.close();
    }
  }

  return recorder.finalize({
    skipVideo: Boolean(options.skipVideo),
    skipDocs: Boolean(options.skipDocs),
    skipTour: Boolean(options.skipTour),
  });
}
