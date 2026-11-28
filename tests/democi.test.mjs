import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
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
      generator: 'democi@0.1.0',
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
