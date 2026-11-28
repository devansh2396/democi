import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import YAML from 'yaml';
import {
  buildDocsMarkdown,
  buildInteractiveTour,
  clampViewportBox,
  computeZoomWindowOrigin,
  parseDemoSpec,
  runDemoSpec,
} from '../src/index.mjs';

const execFileAsync = promisify(execFile);

test('parseDemoSpec validates required fields cleanly', async () => {
  const valid = await parseDemoSpec({
    name: 'Checkout Tour',
    baseUrl: 'https://example.com/',
    steps: [{ title: 'Step 1', selector: 'h1' }],
  });
  assert.equal(valid.baseUrl, 'https://example.com');
  assert.equal(valid.viewport.width, 1280);
  assert.equal(valid.steps.length, 1);

  await assert.rejects(() => parseDemoSpec({ steps: [{ title: 'No URL' }] }), /baseUrl/);
  await assert.rejects(() => parseDemoSpec({ baseUrl: 'https://example.com', steps: [] }), /steps/);
});

test('clampViewportBox and computeZoomWindowOrigin stay strictly inside viewport bounds', () => {
  const box = clampViewportBox(
    { x: -25, y: 740, width: 320, height: 180 },
    { width: 1280, height: 800 },
  );
  assert.equal(box.hasTargetBox, true);
  assert.ok(box.x >= 0 && box.x + box.width <= 1280);
  assert.ok(box.y >= 0 && box.y + box.height <= 800);
  assert.ok(box.zoom >= 1.15 && box.zoom <= 2.2);

  const win = computeZoomWindowOrigin(0.98, 0.96, 1.8);
  assert.ok(win.ox >= 0 && win.ox + 1 / win.scale <= 1.0001);
  assert.ok(win.oy >= 0 && win.oy + 1 / win.scale <= 1.0001);
});

test('buildInteractiveTour & buildDocsMarkdown generate self-hosted bundles, respect watermark, and escape scripts', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-unit-'));
  try {
    await fs.mkdir(path.join(tmpDir, 'screenshots'), { recursive: true });
    const dummyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=',
      'base64',
    );
    await fs.writeFile(path.join(tmpDir, 'screenshots', 'step-01-test.png'), dummyPng);

    const manifest = {
      schemaVersion: '1.0',
      generator: 'democi@0.2.1',
      name: 'XSS </script> Test',
      description: 'Checks watermark toggle & markdown docs.',
      generatedAt: '2026-11-28T09:00:00.000Z',
      viewport: { width: 1280, height: 800 },
      hideWatermark: false,
      cta: { label: 'Book Demo', url: 'https://devansh2396.github.io/democi/', captureEmail: false, webhookUrl: null },
      steps: [
        {
          index: 1,
          id: 'test',
          title: 'Click </script><img src=x onerror=alert(1)>',
          description: 'Safe output',
          selector: '#btn',
          action: 'click',
          screenshot: 'screenshots/step-01-test.png',
          viewport: { width: 1280, height: 800 },
          box: clampViewportBox({ x: 100, y: 120, width: 200, height: 48 }, { width: 1280, height: 800 }),
        },
      ],
    };

    const tourOut = await buildInteractiveTour(manifest, tmpDir);
    const htmlWithBadge = await fs.readFile(tourOut.indexPath, 'utf-8');
    const embedJs = await fs.readFile(tourOut.embedPath, 'utf-8');

    assert.ok(htmlWithBadge.includes('Built with <strong>DemoCI</strong>'));
    assert.ok(!htmlWithBadge.includes('</script><img'));
    assert.ok(htmlWithBadge.includes('\\u003c/script\\u003e'));
    assert.ok(embedJs.includes('democi-embed-wrap'));

    const docsOut = await buildDocsMarkdown(manifest, tmpDir);
    const guide = await fs.readFile(docsOut.guidePath, 'utf-8');
    assert.ok(guide.includes('![Click </script><img src=x onerror=alert(1)>](assets/step-01-test.png)'));

    await buildInteractiveTour({ ...manifest, hideWatermark: true }, tmpDir);
    const htmlHiddenBadge = await fs.readFile(tourOut.indexPath, 'utf-8');
    assert.ok(htmlHiddenBadge.includes('"hideWatermark":true'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('action.yml metadata satisfies GitHub Marketplace <125 character description limit', async () => {
  const actionRaw = await fs.readFile(new URL('../action.yml', import.meta.url), 'utf-8');
  const parsed = YAML.parse(actionRaw);
  assert.ok(parsed.description.length > 10 && parsed.description.length <= 125);
});

test('End-to-End Integration: Playwright Chromium + YAML Spec -> Tour, Docs & ffprobe H.264 MP4', async () => {
  const appHtml = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { margin: 0; font-family: system-ui; background: #0b1020; color: #f8fafc; padding: 36px; }
        .bar { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; background: #162038; border-radius: 12px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; }
        .card { background: #131c31; border: 1px solid #263452; border-radius: 14px; padding: 24px; }
        button { background: #10b981; color: #052e16; border: 0; border-radius: 8px; padding: 12px 18px; font-weight: 700; cursor: pointer; font-size: 15px; }
        .status { margin-top: 14px; padding: 12px; border-radius: 8px; background: #0f172a; border: 1px solid #1e293b; }
      </style>
    </head>
    <body>
      <div class="bar">
        <strong id="brand">Acme Workspace</strong>
        <span class="customer-pii">jane.doe@enterprise-client.io</span>
      </div>
      <div class="grid">
        <div class="card">
          <h1>Billing & API Usage Overview</h1>
          <p>Switch tabs or generate a scoped key directly in your dashboard.</p>
          <button id="create-key-btn" type="button" onclick="document.getElementById('key-panel').textContent='Key created: live_9988'">Create API Key</button>
        </div>
        <div class="card">
          <h2>Audit Stream</h2>
          <div class="status" id="key-panel">No API key generated yet.</div>
          <button id="deploy-btn" type="button" style="margin-top:16px;" onclick="document.getElementById('key-panel').textContent='Synced 3 outputs to production!'">Sync Walkthrough</button>
        </div>
      </div>
    </body>
  </html>`;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(appHtml);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-e2e-'));
  const specPath = path.join(tmpOut, 'democi.yml');

  try {
    const specYaml = `name: Acme Workspace Onboarding
description: E2E automated capture verification
baseUrl: ${baseUrl}
viewport:
  width: 1280
  height: 800
steps:
  - id: workspace-hero
    title: Review Workspace Overview
    description: Customer PII is masked automatically before saving screenshots.
    selector: h1
    mask:
      - .customer-pii
    action: observe
  - id: create-key
    title: Generate API Key
    description: Click Create API Key to provision credentials.
    selector: "#create-key-btn"
    mask:
      - .customer-pii
    action: click
  - id: sync-output
    title: Verify Provisioned State
    description: Confirm live updated UI status in one step.
    selector: "#deploy-btn"
    captureTiming: after
    action: click
`;
    await fs.writeFile(specPath, specYaml, 'utf-8');

    const result = await runDemoSpec(specPath, { outDir: path.join(tmpOut, 'out') });
    assert.equal(result.manifest.steps.length, 3);

    for (const step of result.manifest.steps) {
      assert.ok(step.box.width > 0 && step.box.height > 0, `Step ${step.id} box empty`);
      const pngStat = await fs.stat(path.join(tmpOut, 'out', step.screenshot));
      assert.ok(pngStat.size > 10000, `Step ${step.id} PNG too small: ${pngStat.size}`);
    }

    const indexStat = await fs.stat(result.outputs.tour.indexPath);
    const embedStat = await fs.stat(result.outputs.tour.embedPath);
    const guideStat = await fs.stat(result.outputs.docs.guidePath);
    assert.ok(indexStat.size > 4000);
    assert.ok(embedStat.size > 500);
    assert.ok(guideStat.size > 300);

    assert.equal(result.outputs.video.skipped, false, result.outputs.video.reason);
    const mp4Path = result.outputs.video.videoPath;
    const mp4Stat = await fs.stat(mp4Path);
    assert.ok(mp4Stat.size > 20000);

    let ffprobeBin = null;
    for (const candidate of [process.env.FFPROBE_PATH, 'ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].filter(Boolean)) {
      try {
        await execFileAsync(candidate, ['-version'], { timeout: 4000 });
        ffprobeBin = candidate;
        break;
      } catch {
        // try next candidate
      }
    }
    assert.ok(ffprobeBin, 'ffprobe binary not found in PATH or Homebrew paths');
    const { stdout } = await execFileAsync(ffprobeBin, [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_streams',
      '-show_format',
      mp4Path,
    ]);
    const probe = JSON.parse(stdout);
    const videoStream = probe.streams.find((s) => s.codec_type === 'video');
    assert.ok(videoStream, 'Missing video stream in demo.mp4');
    assert.equal(videoStream.codec_name, 'h264');
    assert.ok(Number(probe.format.duration) > 3, `Expected >3s duration, got ${probe.format.duration}`);
  } finally {
    await fs.rm(tmpOut, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  }
});

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

test('v0.2.0 auth: storageState file and DEMOCI_STORAGE_STATE_B64 unlock cookie-gated dashboards', async () => {
  const server = http.createServer((req, res) => {
    const cookie = String(req.headers.cookie || '');
    if (!cookie.includes('session=valid_demo_token')) {
      res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1 id="unauth">Unauthorized</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body style="padding:40px;font-family:sans-serif"><h1 id="auth-dash">Authenticated Billing Console</h1></body></html>');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-auth-'));
  const prevB64 = process.env.DEMOCI_STORAGE_STATE_B64;
  delete process.env.DEMOCI_STORAGE_STATE_B64;

  try {
    const storageStateObj = {
      cookies: [
        {
          name: 'session',
          value: 'valid_demo_token',
          domain: '127.0.0.1',
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 3600,
          httpOnly: false,
          secure: false,
          sameSite: 'Lax',
        },
      ],
      origins: [],
    };
    const authPath = path.join(tmpDir, 'auth.json');
    const specPath = path.join(tmpDir, 'democi.yml');
    await fs.writeFile(authPath, JSON.stringify(storageStateObj), 'utf-8');
    await fs.writeFile(
      specPath,
      `name: Cookie Auth Demo\nbaseUrl: ${baseUrl}\nauth:\n  storageState: ./auth.json\nsteps:\n  - id: dash\n    title: Signed-In Billing View\n    selector: "#auth-dash"\n    action: observe\n`,
      'utf-8',
    );

    const fileRun = await runDemoSpec(specPath, { outDir: path.join(tmpDir, 'out-file'), skipVideo: true });
    assert.equal(fileRun.manifest.steps.length, 1);
    assert.equal(fileRun.manifest.steps[0].selector, '#auth-dash');

    process.env.DEMOCI_STORAGE_STATE_B64 = Buffer.from(JSON.stringify(storageStateObj)).toString('base64');
    const envRun = await runDemoSpec(
      {
        name: 'Env Auth Demo',
        baseUrl,
        steps: [{ id: 'dash-b64', title: 'Signed-In Env View', selector: '#auth-dash', action: 'observe' }],
      },
      { outDir: path.join(tmpDir, 'out-b64'), skipVideo: true },
    );
    assert.equal(envRun.manifest.steps.length, 1);
    assert.ok(envRun.manifest.steps[0].box.width > 0);
  } finally {
    if (prevB64 === undefined) delete process.env.DEMOCI_STORAGE_STATE_B64;
    else process.env.DEMOCI_STORAGE_STATE_B64 = prevB64;
    await fs.rm(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  }
});

test('v0.2.0 routes: deterministic YAML routes stub Stripe checkout & API calls without network hits', async () => {
  let apiHits = 0;
  const server = http.createServer((req, res) => {
    if (req.url === '/api/stripe-checkout') {
      apiHits += 1;
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'real endpoint should be mocked' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body style="padding:40px;font-family:sans-serif">
      <h1>Checkout Mock Demo</h1>
      <div id="mount">Loading...</div>
      <script>
        fetch('/api/stripe-checkout')
          .then(function (r) { return r.json(); })
          .then(function (d) {
            var el = document.createElement('div');
            el.id = 'stripe-result-ready';
            el.textContent = d.status + ':' + d.plan;
            document.getElementById('mount').appendChild(el);
          });
      </script>
    </body></html>`);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-routes-'));

  try {
    const res = await runDemoSpec(
      {
        name: 'Stripe Route Mock Tour',
        baseUrl,
        routes: [
          {
            url: '**/api/stripe-checkout',
            status: 200,
            body: { status: 'mocked_paid', plan: 'Team' },
          },
        ],
        steps: [
          {
            id: 'mocked-stripe',
            title: 'Deterministic Stripe State',
            waitForSelector: '#stripe-result-ready',
            selector: '#stripe-result-ready',
            action: 'observe',
          },
        ],
      },
      { outDir: path.join(tmpDir, 'out'), skipVideo: true },
    );
    assert.equal(apiHits, 0, 'Real /api/stripe-checkout endpoint must not be hit when mocked');
    assert.equal(res.manifest.steps.length, 1);
    assert.ok(res.manifest.steps[0].box.width > 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  }
});

test('v0.2.0 auth headers: extraHTTPHeaders expands env vars safely and rejects missing vars', async () => {
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer secret_test_123') {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1 id="denied">Forbidden</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body style="padding:40px;font-family:sans-serif"><h1 id="bearer-ok">Token Authorized</h1></body></html>');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-hdrs-'));
  const prevTok = process.env.DEMOCI_TEST_TOKEN;
  delete process.env.DEMOCI_MISSING_VAR_XYZ;

  try {
    process.env.DEMOCI_TEST_TOKEN = 'secret_test_123';
    const okRun = await runDemoSpec(
      {
        name: 'Header Auth Tour',
        baseUrl,
        auth: {
          extraHTTPHeaders: {
            Authorization: 'Bearer ${DEMOCI_TEST_TOKEN}',
          },
        },
        steps: [{ id: 'bearer', title: 'Authorized Header View', selector: '#bearer-ok', action: 'observe' }],
      },
      { outDir: path.join(tmpDir, 'out'), skipVideo: true },
    );
    assert.equal(okRun.manifest.steps.length, 1);
    assert.ok(okRun.manifest.steps[0].box.width > 0);

    await assert.rejects(
      () =>
        runDemoSpec(
          {
            name: 'Missing Env Tour',
            baseUrl,
            auth: {
              extraHTTPHeaders: {
                Authorization: 'Bearer ${DEMOCI_MISSING_VAR_XYZ}',
              },
            },
            steps: [{ id: 'nope', title: 'Should Fail Fast', selector: 'body' }],
          },
          { outDir: path.join(tmpDir, 'out-fail'), skipVideo: true },
        ),
      /DEMOCI_MISSING_VAR_XYZ/,
    );
  } finally {
    if (prevTok === undefined) delete process.env.DEMOCI_TEST_TOKEN;
    else process.env.DEMOCI_TEST_TOKEN = prevTok;
    await fs.rm(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  }
});

test('v0.2.0 CDP attach: connectOverCDP reuses signed-in context and leaves browser alive', async () => {
  const server = http.createServer((req, res) => {
    const cookie = String(req.headers.cookie || '');
    if (!cookie.includes('session=cdp_live_cookie')) {
      res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1 id="cdp-login">Login Gate</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body style="padding:40px;font-family:sans-serif"><h1 id="cdp-authed">Persistent CDP Dashboard</h1></body></html>');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const cdpPort = await getFreePort();
  const cdpUrl = `http://127.0.0.1:${cdpPort}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'democi-cdp-'));
  const userDataDir = path.join(tmpDir, 'chrome-profile');
  await fs.mkdir(userDataDir, { recursive: true });

  const chromeProc = spawn(
    chromium.executablePath(),
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  try {
    let ready = false;
    for (let i = 0; i < 60; i += 1) {
      const r = await fetch(`${cdpUrl}/json/version`).catch(() => null);
      if (r && r.ok) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    assert.ok(ready, 'Persistent Chromium CDP server failed to become ready');

    const setupBrowser = await chromium.connectOverCDP(cdpUrl);
    try {
      const setupContext = setupBrowser.contexts()[0];
      assert.ok(setupContext, 'Expected default browser context on CDP browser');
      await setupContext.addCookies([
        {
          name: 'session',
          value: 'cdp_live_cookie',
          url: baseUrl,
        },
      ]);
    } finally {
      await setupBrowser.close();
    }

    const res = await runDemoSpec(
      {
        name: 'Persistent CDP Tour',
        baseUrl,
        steps: [{ id: 'cdp-step', title: 'CDP Dashboard', selector: '#cdp-authed', action: 'observe' }],
      },
      { outDir: path.join(tmpDir, 'out'), cdpUrl, skipVideo: true },
    );

    assert.equal(res.manifest.steps.length, 1);
    const pngStat = await fs.stat(path.join(tmpDir, 'out', res.manifest.steps[0].screenshot));
    assert.ok(pngStat.size > 5000, `Expected PNG > 5000 bytes, got ${pngStat.size}`);

    const afterVersion = await fetch(`${cdpUrl}/json/version`);
    assert.equal(afterVersion.status, 200, 'Host browser must stay alive after DemoCI CDP disconnect');
  } finally {
    chromeProc.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!chromeProc.killed) chromeProc.kill('SIGKILL');
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
});
