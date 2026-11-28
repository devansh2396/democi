/* DemoCI Self-Hostable Drop-In Embed (v0.1.0) */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var src = script.getAttribute('data-democi-src');
  if (!src) {
    src = script.src.replace(/embed\.js(\?.*)?$/, 'index.html');
  }
  var wrap = document.createElement('div');
  wrap.className = 'democi-embed-wrap';
  wrap.style.position = 'relative';
  wrap.style.width = '100%';
  wrap.style.aspectRatio = "1280 / 800";
  wrap.style.borderRadius = '16px';
  wrap.style.overflow = 'hidden';
  wrap.style.border = '1px solid rgba(148, 163, 184, 0.22)';
  wrap.style.boxShadow = '0 24px 60px rgba(0, 0, 0, 0.35)';
  wrap.style.background = '#09090b';

  var iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.title = "Fast and reliable end-to-end testing for modern web apps — Live Product Tour";
  iframe.loading = 'lazy';
  iframe.allow = 'fullscreen';
  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.border = '0';
  iframe.style.display = 'block';

  wrap.appendChild(iframe);
  script.parentNode.insertBefore(wrap, script.nextSibling);
})();
