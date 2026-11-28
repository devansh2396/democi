# DemoCI — Demo-as-Code

**Live Interactive Showcase:** https://devansh2396.github.io/democi/  
**Request a Free Custom Tour + MP4 for Your App:** [Open a 10-second Request](https://github.com/devansh2396/democi/issues/new?title=Free+DemoCI+Tour+Request&body=App+URL%3A+%0AFlow+to+capture%3A+)

![DemoCI auto-zoom walkthrough preview](docs/assets/democi-preview.gif)

Stop paying `$500–$1,200/mo` and re-recording product tours by hand every sprint. **DemoCI** turns your existing Playwright UI tests or a 10-line `democi.yml` spec in CI into **three synced deliverables on every `git push`**:

1. **Interactive Spotlight Product Tour (`tour/index.html` + `embed.js`)** — smooth animated zoom/spotlight locked to real DOM bounding boxes, pulsing hotspot beacons, PII selector masking, keyboard navigation, CTA lead capture, and zero vendor lock-in.
2. **Auto-Zoom Demo Video (`video/demo.mp4`)** — crisp H.264 30fps walkthrough zooming smoothly into exact click targets via local FFmpeg.
3. **Annotated Docs Guide (`docs/guide.md`)** — clean Markdown + step PNGs ready for Mintlify, Docusaurus, GitBook, or GitHub READMEs.

---

## Quickstart

```bash
# Run directly via npx from npm
npx @shipcraftlabs/democi init
npx @shipcraftlabs/democi run democi.yml --out ./democi-out
npx @shipcraftlabs/democi export-bundle --in ./democi-out --out ./public/tour
```

If installed locally as a dev dependency:

```bash
npm install -D @shipcraftlabs/democi
npx democi run democi.yml --out ./democi-out
```

---

## GitHub Action (Auto-Update Demos on Every Push)

```yaml
- uses: devansh2396/democi@v0.2.0
  with:
    spec: democi.yml
    out-dir: public/demo
    storage-state-b64: ${{ secrets.DEMOCI_STORAGE_STATE_B64 }}
```

---

## Authenticated SaaS, OAuth/2FA & Stripe Iframes (`v0.2.0`)

1. **Clear OAuth / SSO / 2FA once (`democi auth save`):**
   ```bash
   npx @shipcraftlabs/democi auth save https://app.yourproduct.com/login --out auth.json
   # Pass locally via --storage-state auth.json, or base64-encode auth.json into DEMOCI_STORAGE_STATE_B64 for CI
   ```
2. **Attach to a persistent signed-in browser (`--cdp-url`):** Launch Chromium with `--remote-debugging-port=9222`, clear any live third-party auth gate once, and run `democi run democi.yml --cdp-url http://127.0.0.1:9222`. DemoCI reuses your existing signed-in context on a fresh tab and disconnects cleanly without killing your browser.
3. **Mock Stripe Checkout iframes & flaky APIs deterministically in YAML (`routes` + `extraHTTPHeaders`):**
   ```yaml
   auth:
     extraHTTPHeaders:
       Authorization: "Bearer ${DEMO_API_TOKEN}"
   routes:
     - url: "**/api/checkout/session"
       status: 200
       body:
         sessionUrl: "https://checkout.stripe.com/c/pay/demo_mock"
         status: "complete"
   ```

---

## Playwright SDK Usage

```js
import { test } from '@playwright/test';
import { createDemoRecorder } from '@shipcraftlabs/democi/sdk';

test('onboarding tour', async ({ page }) => {
  const demo = createDemoRecorder({
    name: 'Workspace Onboarding',
    outDir: './democi-out',
  });
  await page.goto('https://yourapp.com');
  await demo.step(page, {
    title: 'Create a project',
    description: 'Click New Project and mask customer emails automatically.',
    selector: '[data-testid="new-project"]',
    mask: ['.user-email'],
    action: 'click',
  });
  await demo.finalize();
});
```

---

## Founding Pricing & Self-Serve Checkout

- **MIT Open-Source CLI & Self-Hosted Export:** `$0` forever (`tour/`, `video/`, `docs/` belong to you with zero lock-in).
- **Founding Pro (`$24.50/mo`, normally `$49/mo`):** Remove `"Built with DemoCI"` watermark, hosted analytics, `500` managed CI runs/mo, MP4 + GIF pipelines.
- **Founding Team (`$74.50/mo`, normally `$149/mo`):** **Unlimited team seats**, PII selector masking, PR visual-diff reviews, custom webhooks, zero Navattic/Storylane seat tax.

Ready to lock `50%` Founding pricing via instant card checkout (backed by Paddle Merchant of Record & 14-day refund) or request a free 60-second custom sample?
- **Self-Serve Card Checkout (Code `FOUNDING50`):** https://democi-web.vercel.app/#pricing
- [Request a free 60-second sample on GitHub](https://github.com/devansh2396/democi/issues/new?title=Free+DemoCI+Tour+Request&body=App+URL%3A+%0AFlow+to+capture%3A+)
- Email: `futurewealth.ailab@gmail.com`
