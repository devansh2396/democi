import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Safely serialize JSON for inline <script type="application/json"> embedding.
 */
function safeJsonForHtml(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/**
 * Build a zero-dependency, self-hostable interactive product tour bundle (index.html, embed.js, manifest.json, assets/).
 */
export async function buildInteractiveTour(manifest, outDir) {
  const tourDir = path.join(outDir, 'tour');
  const assetsDir = path.join(tourDir, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  const localSteps = [];
  for (const step of manifest.steps) {
    const srcImg = path.join(outDir, step.screenshot);
    const baseName = path.basename(step.screenshot);
    const dstImg = path.join(assetsDir, baseName);
    await fs.copyFile(srcImg, dstImg);
    localSteps.push({
      ...step,
      screenshot: path.posix.join('assets', baseName),
    });
  }

  const tourManifest = {
    ...manifest,
    steps: localSteps,
  };

  const tourManifestPath = path.join(tourDir, 'manifest.json');
  await fs.writeFile(tourManifestPath, `${JSON.stringify(tourManifest, null, 2)}\n`, 'utf-8');

  const html = buildPlayerHtml(tourManifest);
  const indexPath = path.join(tourDir, 'index.html');
  await fs.writeFile(indexPath, html, 'utf-8');

  const embedJs = buildEmbedScript(manifest);
  const embedPath = path.join(tourDir, 'embed.js');
  await fs.writeFile(embedPath, embedJs, 'utf-8');

  return {
    tourDir,
    indexPath,
    embedPath,
    manifestPath: tourManifestPath,
  };
}

function buildEmbedScript(manifest) {
  const ratio = `${manifest.viewport?.width || 1280} / ${manifest.viewport?.height || 800}`;
  return `/* DemoCI Self-Hostable Drop-In Embed (v0.1.0) */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var src = script.getAttribute('data-democi-src');
  if (!src) {
    src = script.src.replace(/embed\\.js(\\?.*)?$/, 'index.html');
  }
  var wrap = document.createElement('div');
  wrap.className = 'democi-embed-wrap';
  wrap.style.position = 'relative';
  wrap.style.width = '100%';
  wrap.style.aspectRatio = ${JSON.stringify(ratio)};
  wrap.style.borderRadius = '16px';
  wrap.style.overflow = 'hidden';
  wrap.style.border = '1px solid rgba(148, 163, 184, 0.22)';
  wrap.style.boxShadow = '0 24px 60px rgba(0, 0, 0, 0.35)';
  wrap.style.background = '#09090b';

  var iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.title = ${JSON.stringify(manifest.name || 'Interactive Product Tour')};
  iframe.loading = 'lazy';
  iframe.allow = 'fullscreen';
  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.border = '0';
  iframe.style.display = 'block';

  wrap.appendChild(iframe);
  script.parentNode.insertBefore(wrap, script.nextSibling);
})();
`;
}

function buildPlayerHtml(manifest) {
  const manifestJson = safeJsonForHtml(manifest);
  const ratio = `${manifest.viewport?.width || 1280} / ${manifest.viewport?.height || 800}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DemoCI Tour</title>
  <style>
    :root {
      --bg: #09090b;
      --surface: #111216;
      --border: rgba(148, 163, 184, 0.2);
      --text: #f4f4f5;
      --muted: #a1a1aa;
      --accent: #10b981;
      --accent-glow: rgba(16, 185, 129, 0.45);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: var(--bg);
      color: var(--text);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
    }
    .player-shell {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      background: radial-gradient(circle at top right, rgba(16, 185, 129, 0.08), transparent 45%), var(--bg);
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      background: rgba(17, 18, 22, 0.9);
      backdrop-filter: blur(8px);
      z-index: 20;
    }
    .brand-group { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .dots { display: flex; gap: 6px; flex-shrink: 0; }
    .dot { width: 9px; height: 9px; border-radius: 999px; background: rgba(148,163,184,0.35); }
    .dot.r { background: #ef4444; opacity: 0.78; }
    .dot.y { background: #f59e0b; opacity: 0.78; }
    .dot.g { background: #10b981; opacity: 0.82; }
    .tour-title {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--text);
    }
    .url-bar {
      display: none;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #a1a1aa;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(148, 163, 184, 0.16);
      border-radius: 999px;
      padding: 3px 10px;
      max-width: 240px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @media (min-width: 720px) { .url-bar { display: inline-flex; } }
    .url-lock { width: 6px; height: 6px; border-radius: 999px; background: var(--accent); flex-shrink: 0; }
    .top-actions { display: flex; align-items: center; gap: 8px; }
    .pill-counter {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255,255,255,0.03);
    }
    .icon-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: rgba(255,255,255,0.04);
      color: var(--text);
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }
    .icon-btn:hover { background: rgba(255,255,255,0.09); border-color: rgba(16,185,129,0.5); }
    .stage-outer {
      position: relative;
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      overflow: hidden;
    }
    .stage-viewport {
      position: relative;
      width: 100%;
      max-height: 100%;
      aspect-ratio: ${ratio};
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--border);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      background: #050507;
    }
    .stage-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform-origin: 0 0;
      transition: transform 560ms cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }
    .stage-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      user-select: none;
      -webkit-user-drag: none;
    }
    .spotlight {
      position: absolute;
      border-radius: 8px;
      border: 2px solid var(--accent);
      box-shadow: 0 0 0 9999px rgba(4, 6, 10, 0.56), 0 0 24px var(--accent-glow);
      transition: all 420ms cubic-bezier(0.22, 1, 0.36, 1);
      pointer-events: none;
    }
    .hotspot {
      position: absolute;
      width: 24px;
      height: 24px;
      margin-left: -12px;
      margin-top: -12px;
      border-radius: 999px;
      background: var(--accent);
      border: 2px solid #ecfdf5;
      box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.3);
      cursor: pointer;
      animation: democi-pulse 1.8s infinite;
      z-index: 6;
    }
    @keyframes democi-pulse {
      0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.65); transform: scale(1); }
      70% { box-shadow: 0 0 0 14px rgba(16, 185, 129, 0); transform: scale(1.08); }
      100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); transform: scale(1); }
    }
    .demo-cursor {
      position: absolute;
      width: 24px;
      height: 24px;
      margin-left: -4px;
      margin-top: -3px;
      pointer-events: none;
      z-index: 9;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.65));
      transition: left 620ms cubic-bezier(0.22, 1, 0.36, 1), top 620ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms ease;
    }
    .demo-cursor.clicking { transform: scale(0.84); }
    .cursor-ripple {
      position: absolute;
      width: 32px;
      height: 32px;
      margin-left: -16px;
      margin-top: -16px;
      border-radius: 999px;
      border: 2px solid #34d399;
      opacity: 0;
      pointer-events: none;
      z-index: 8;
    }
    .cursor-ripple.animate { animation: democi-ripple 650ms cubic-bezier(0.22, 1, 0.36, 1) 260ms 1; }
    @keyframes democi-ripple {
      0% { transform: scale(0.35); opacity: 0.9; }
      100% { transform: scale(1.65); opacity: 0; }
    }
    .tooltip-card {
      position: absolute;
      width: min(320px, calc(100% - 28px));
      background: rgba(15, 17, 23, 0.94);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(16, 185, 129, 0.45);
      border-radius: 12px;
      padding: 14px 16px;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65);
      z-index: 15;
      transition: left 360ms ease, top 360ms ease;
    }
    .tooltip-kicker {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent);
      margin-bottom: 4px;
    }
    .tooltip-title { font-size: 15px; font-weight: 700; margin: 0 0 6px 0; color: #fff; }
    .tooltip-desc { font-size: 13px; line-height: 1.45; margin: 0 0 12px 0; color: #d4d4d8; }
    .tooltip-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .btn-primary {
      appearance: none;
      border: 0;
      background: var(--accent);
      color: #022c22;
      font-weight: 700;
      font-size: 12px;
      padding: 7px 13px;
      border-radius: 8px;
      cursor: pointer;
    }
    .btn-primary:hover { filter: brightness(1.08); }
    .btn-secondary {
      appearance: none;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font-weight: 600;
      font-size: 12px;
      padding: 6px 11px;
      border-radius: 8px;
      cursor: pointer;
    }
    .btn-secondary:disabled { opacity: 0.35; cursor: not-allowed; }
    .cta-modal {
      position: absolute;
      inset: 0;
      background: rgba(7, 9, 13, 0.86);
      backdrop-filter: blur(10px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 30;
      padding: 20px;
    }
    .cta-modal.open { display: flex; }
    .cta-panel {
      width: min(420px, 100%);
      background: #11131a;
      border: 1px solid rgba(16, 185, 129, 0.45);
      border-radius: 14px;
      padding: 22px;
      text-align: center;
      box-shadow: 0 24px 64px rgba(0,0,0,0.65);
    }
    .cta-panel h3 { margin: 0 0 8px 0; font-size: 19px; }
    .cta-panel p { margin: 0 0 16px 0; font-size: 13px; color: var(--muted); line-height: 1.5; }
    .cta-form { display: flex; flex-direction: column; gap: 10px; }
    .cta-input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(255,255,255,0.04);
      color: #fff;
      font-size: 13px;
    }
    .bottombar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 14px;
      border-top: 1px solid var(--border);
      background: rgba(17, 18, 22, 0.9);
      gap: 10px;
    }
    .step-dots { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .step-pip {
      width: 22px;
      height: 5px;
      border-radius: 999px;
      border: 0;
      background: rgba(148, 163, 184, 0.28);
      cursor: pointer;
      padding: 0;
      transition: all 150ms ease;
    }
    .step-pip.active { width: 32px; background: var(--accent); }
    .watermark {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 600;
      color: #a1a1aa;
      text-decoration: none;
      padding: 4px 9px;
      border-radius: 999px;
      border: 1px solid rgba(16, 185, 129, 0.3);
      background: rgba(16, 185, 129, 0.08);
    }
    .watermark strong { color: #34d399; }
    .watermark:hover { border-color: rgba(16, 185, 129, 0.7); color: #fff; }
  </style>
</head>
<body>
  <div class="player-shell" id="democi-root">
    <div class="topbar">
      <div class="brand-group">
        <div class="dots"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span></div>
        <div class="tour-title" id="tour-title">Interactive Product Tour</div>
        <div class="url-bar" id="url-bar" aria-hidden="true"><span class="url-lock"></span><span id="url-bar-text">app</span></div>
      </div>
      <div class="top-actions">
        <span class="pill-counter" id="step-counter">1 / 1</span>
        <button class="icon-btn" id="btn-autoplay" type="button">Auto Play</button>
        <button class="icon-btn" id="btn-zoom-toggle" type="button">Reset Zoom</button>
        <button class="icon-btn" id="btn-fullscreen" type="button">Fullscreen</button>
      </div>
    </div>

    <div class="stage-outer">
      <div class="stage-viewport" id="stage-viewport">
        <div class="stage-canvas" id="stage-canvas">
          <img class="stage-img" id="stage-img" alt="Product walkthrough step" />
          <div class="spotlight" id="spotlight"></div>
          <button class="hotspot" id="hotspot" type="button" aria-label="Advance walkthrough step"></button>
          <div class="cursor-ripple" id="cursor-ripple"></div>
          <svg class="demo-cursor" id="demo-cursor" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4.5 2.5L19.5 11.2L12.7 13.4L10.3 20.2L4.5 2.5Z" fill="#ffffff" stroke="#09090b" stroke-width="1.6" stroke-linejoin="round" />
          </svg>
        </div>

        <div class="tooltip-card" id="tooltip-card">
          <div class="tooltip-kicker" id="tooltip-kicker">Step 1</div>
          <h2 class="tooltip-title" id="tooltip-title">Step Title</h2>
          <p class="tooltip-desc" id="tooltip-desc"></p>
          <div class="tooltip-nav">
            <button class="btn-secondary" id="btn-prev" type="button">Back</button>
            <button class="btn-primary" id="btn-next" type="button">Next</button>
          </div>
        </div>

        <div class="cta-modal" id="cta-modal">
          <div class="cta-panel">
            <h3 id="cta-heading">Ready to automate your demos?</h3>
            <p id="cta-sub">Tour complete. Generated directly from Playwright + DemoCI in CI.</p>
            <div class="cta-form" id="cta-form-wrap">
              <input class="cta-input" id="cta-email" type="email" placeholder="work@company.com" style="display:none" />
              <button class="btn-primary" id="cta-submit" type="button">Continue</button>
              <button class="btn-secondary" id="cta-replay" type="button">Replay Tour</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="bottombar">
      <div class="step-dots" id="step-dots"></div>
      <a class="watermark" id="democi-watermark" href="https://devansh2396.github.io/democi/?ref=embed" target="_blank" rel="noopener noreferrer">
        Built with <strong>DemoCI</strong>
      </a>
    </div>
  </div>

  <script type="application/json" id="democi-manifest">${manifestJson}</script>
  <script>
    (function () {
      var manifest = JSON.parse(document.getElementById('democi-manifest').textContent);
      var steps = manifest.steps || [];
      var idx = 0;
      var zoomEnabled = true;
      var autoTimer = null;

      var titleEl = document.getElementById('tour-title');
      var urlBarEl = document.getElementById('url-bar');
      var urlBarTextEl = document.getElementById('url-bar-text');
      var counterEl = document.getElementById('step-counter');
      var canvasEl = document.getElementById('stage-canvas');
      var imgEl = document.getElementById('stage-img');
      var spotEl = document.getElementById('spotlight');
      var hotspotEl = document.getElementById('hotspot');
      var cursorEl = document.getElementById('demo-cursor');
      var rippleEl = document.getElementById('cursor-ripple');
      var cardEl = document.getElementById('tooltip-card');
      var kickerEl = document.getElementById('tooltip-kicker');
      var cardTitleEl = document.getElementById('tooltip-title');
      var cardDescEl = document.getElementById('tooltip-desc');
      var prevBtn = document.getElementById('btn-prev');
      var nextBtn = document.getElementById('btn-next');
      var dotsEl = document.getElementById('step-dots');
      var autoBtn = document.getElementById('btn-autoplay');
      var zoomBtn = document.getElementById('btn-zoom-toggle');
      var fsBtn = document.getElementById('btn-fullscreen');
      var watermarkEl = document.getElementById('democi-watermark');
      var ctaModal = document.getElementById('cta-modal');
      var ctaHeading = document.getElementById('cta-heading');
      var ctaSub = document.getElementById('cta-sub');
      var ctaEmail = document.getElementById('cta-email');
      var ctaSubmit = document.getElementById('cta-submit');
      var ctaReplay = document.getElementById('cta-replay');
      var rootEl = document.getElementById('democi-root');

      titleEl.textContent = manifest.name || 'Interactive Product Tour';
      if (manifest.hideWatermark && watermarkEl) {
        watermarkEl.style.display = 'none';
      }

      function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

      function formatDisplayUrl(raw) {
        if (!raw) return 'app.pulsemetrics.dev';
        try {
          var u = new URL(raw);
          var isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
          var host = isLocal ? 'app.pulsemetrics.dev' : u.hostname;
          var p = u.pathname === '/' ? '' : u.pathname;
          return host + p;
        } catch {
          return 'app.pulsemetrics.dev';
        }
      }

      function stopAutoPlay() {
        if (autoTimer) {
          clearInterval(autoTimer);
          autoTimer = null;
        }
        if (autoBtn) autoBtn.textContent = 'Auto Play';
      }

      function toggleAutoPlay() {
        if (autoTimer) {
          stopAutoPlay();
          return;
        }
        if (autoBtn) autoBtn.textContent = 'Pause';
        autoTimer = setInterval(function () {
          if (idx < steps.length - 1) {
            idx += 1;
            renderStep();
          } else {
            stopAutoPlay();
          }
        }, 2600);
      }

      function renderDots() {
        dotsEl.textContent = '';
        steps.forEach(function (_, i) {
          var pip = document.createElement('button');
          pip.type = 'button';
          pip.className = 'step-pip' + (i === idx ? ' active' : '');
          pip.setAttribute('aria-label', 'Go to step ' + (i + 1));
          pip.addEventListener('click', function () {
            ctaModal.classList.remove('open');
            idx = i;
            renderStep();
          });
          dotsEl.appendChild(pip);
        });
      }

      function renderStep() {
        if (!steps.length) return;
        var s = steps[idx];
        var box = s.box || {};
        if (urlBarEl && urlBarTextEl) {
          urlBarTextEl.textContent = formatDisplayUrl(s.url);
        }
        counterEl.textContent = (idx + 1) + ' / ' + steps.length;
        kickerEl.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length;
        cardTitleEl.textContent = s.title || ('Step ' + (idx + 1));
        cardDescEl.textContent = s.description || '';
        imgEl.src = s.screenshot;
        prevBtn.disabled = idx === 0;
        nextBtn.textContent = idx === steps.length - 1 ? (manifest.cta ? 'Finish' : 'Restart') : 'Next';

        var nx = typeof box.normX === 'number' ? box.normX : 0.1;
        var ny = typeof box.normY === 'number' ? box.normY : 0.1;
        var nw = typeof box.normW === 'number' ? box.normW : 0.8;
        var nh = typeof box.normH === 'number' ? box.normH : 0.8;
        var ncx = typeof box.normCx === 'number' ? box.normCx : 0.5;
        var ncy = typeof box.normCy === 'number' ? box.normCy : 0.5;

        if (box.hasTargetBox) {
          spotEl.style.display = 'block';
          spotEl.style.left = (nx * 100) + '%';
          spotEl.style.top = (ny * 100) + '%';
          spotEl.style.width = (nw * 100) + '%';
          spotEl.style.height = (nh * 100) + '%';
          hotspotEl.style.display = 'block';
          hotspotEl.style.left = (ncx * 100) + '%';
          hotspotEl.style.top = (ncy * 100) + '%';
          if (cursorEl && rippleEl) {
            cursorEl.style.display = 'block';
            cursorEl.style.left = (ncx * 100) + '%';
            cursorEl.style.top = (ncy * 100) + '%';
            rippleEl.style.display = 'block';
            rippleEl.style.left = (ncx * 100) + '%';
            rippleEl.style.top = (ncy * 100) + '%';
            rippleEl.classList.remove('animate');
            void rippleEl.offsetWidth;
            rippleEl.classList.add('animate');
            cursorEl.classList.add('clicking');
            setTimeout(function () { cursorEl.classList.remove('clicking'); }, 220);
          }
        } else {
          spotEl.style.display = 'none';
          hotspotEl.style.display = 'none';
          if (cursorEl) cursorEl.style.display = 'none';
          if (rippleEl) rippleEl.style.display = 'none';
        }

        var scale = zoomEnabled && box.hasTargetBox ? clamp(box.zoom || 1.35, 1, 2.2) : 1;
        var viewFrac = 1 / scale;
        var maxOrigin = Math.max(0, 1 - viewFrac);
        var ox = clamp(ncx - viewFrac / 2, 0, maxOrigin);
        var oy = clamp(ncy - viewFrac / 2, 0, maxOrigin);

        canvasEl.style.transform = 'scale(' + scale + ') translate(' + (-ox * 100) + '%, ' + (-oy * 100) + '%)';

        var screenCx = (ncx - ox) * scale;
        var screenTopY = (ny - oy) * scale;
        var screenBottomY = (ny + nh - oy) * scale;

        var leftPct = clamp(screenCx * 100 - 18, 3, 62);
        var topPct = screenBottomY < 0.62
          ? clamp((screenBottomY * 100) + 3, 6, 70)
          : clamp((screenTopY * 100) - 28, 4, 66);

        cardEl.style.left = leftPct + '%';
        cardEl.style.top = topPct + '%';
        zoomBtn.textContent = zoomEnabled ? 'Reset Zoom' : 'Enable Zoom';
        renderDots();
      }

      function nextStep() {
        if (idx < steps.length - 1) {
          idx += 1;
          renderStep();
          return;
        }
        if (manifest.cta) {
          ctaHeading.textContent = manifest.name || 'Tour Complete';
          ctaSub.textContent = manifest.cta.captureEmail
            ? 'Want these auto-updating demos on every pull request? Enter your work email:'
            : 'Ready to explore more? Continue below or replay this walkthrough.';
          ctaEmail.style.display = manifest.cta.captureEmail ? 'block' : 'none';
          ctaSubmit.textContent = manifest.cta.label || 'Continue';
          ctaModal.classList.add('open');
        } else {
          idx = 0;
          renderStep();
        }
      }

      prevBtn.addEventListener('click', function () {
        stopAutoPlay();
        if (idx > 0) { idx -= 1; renderStep(); }
      });
      nextBtn.addEventListener('click', function () { stopAutoPlay(); nextStep(); });
      hotspotEl.addEventListener('click', function () { stopAutoPlay(); nextStep(); });
      if (autoBtn) autoBtn.addEventListener('click', toggleAutoPlay);
      zoomBtn.addEventListener('click', function () {
        zoomEnabled = !zoomEnabled;
        renderStep();
      });
      fsBtn.addEventListener('click', function () {
        if (!document.fullscreenElement && rootEl.requestFullscreen) {
          rootEl.requestFullscreen().catch(function () {});
        } else if (document.exitFullscreen) {
          document.exitFullscreen().catch(function () {});
        }
      });
      ctaReplay.addEventListener('click', function () {
        stopAutoPlay();
        ctaModal.classList.remove('open');
        idx = 0;
        renderStep();
      });
      ctaSubmit.addEventListener('click', function () {
        if (manifest.cta && manifest.cta.captureEmail && ctaEmail.value && manifest.cta.webhookUrl) {
          fetch(manifest.cta.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: ctaEmail.value, source: 'democi-tour', tourName: manifest.name })
          }).catch(function () {});
        }
        if (manifest.cta && manifest.cta.url) {
          window.open(manifest.cta.url, '_top');
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { stopAutoPlay(); nextStep(); }
        if (e.key === 'ArrowLeft' && idx > 0) { stopAutoPlay(); idx -= 1; renderStep(); }
        if (e.key === ' ' && document.activeElement && document.activeElement.tagName !== 'INPUT') {
          e.preventDefault();
          toggleAutoPlay();
        }
        if (e.key === 'Escape') { stopAutoPlay(); ctaModal.classList.remove('open'); }
      });

      renderStep();
    })();
  </script>
</body>
</html>
`;
}
