#!/usr/bin/env node
/**
 * DemoCI CLI — Demo-as-Code compiler turning Playwright or YAML specs into interactive tours, videos & Markdown docs.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runDemoSpec, saveAuthState } from '../src/capture.mjs';

const VERSION = '0.2.1';

function printHelp() {
  console.log(`democi v${VERSION} — Demo-as-Code: Playwright/YAML -> Interactive Tour, Auto-Zoom MP4 & Docs

Usage:
  democi init [--dir .]                   Scaffold starter democi.yml and GitHub Action workflow
  democi auth save <url> [--out auth.json]
                                          Launch headed browser to clear OAuth/SSO/2FA once and save storageState
  democi run [spec.yml] [--out dir] [--no-video] [--storage-state auth.json] [--cdp-url http://127.0.0.1:9222]
                                          Execute Playwright steps (with optional auth/CDP/route mocks) and generate outputs
  democi export-bundle [--in dir] [--out dir]
                                          Copy self-hostable tour static bundle ready for Vercel/S3/CDN
  democi --version | --help`);
}

async function copyRecursive(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyRecursive(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
}

async function handleInit(targetDir) {
  const dir = path.resolve(targetDir || '.');
  const specPath = path.join(dir, 'democi.yml');
  const wfDir = path.join(dir, '.github', 'workflows');
  const wfPath = path.join(wfDir, 'democi.yml');

  const starterYml = `name: Product Onboarding Walkthrough
description: Auto-updating interactive product tour, auto-zoom video, and docs guide.
baseUrl: http://localhost:3000
hideWatermark: false
viewport:
  width: 1280
  height: 800
cta:
  label: Start Free Trial
  url: https://yourapp.com/signup
  captureEmail: true
steps:
  - id: hero
    title: Explore the Workspace
    description: Highlight key workflows automatically on every push.
    selector: h1
    action: observe
`;

  const actionYml = `name: Update Product Demos (DemoCI)
on:
  push:
    branches: [main]

jobs:
  democi:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: npx playwright install chromium
      - run: npx democi run democi.yml --out ./democi-out
      - uses: actions/upload-artifact@v4
        with:
          name: democi-bundle
          path: democi-out/
`;

  await fs.mkdir(wfDir, { recursive: true });
  await fs.writeFile(specPath, starterYml, 'utf-8');
  await fs.writeFile(wfPath, actionYml, 'utf-8');
  console.log(JSON.stringify({ ok: true, created: [specPath, wfPath] }, null, 2));
}

async function main() {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.length === 0 || rawArgs.includes('--help') || rawArgs.includes('-h')) {
    printHelp();
    return;
  }
  if (rawArgs.includes('--version') || rawArgs.includes('-v')) {
    console.log(VERSION);
    return;
  }

  const command = rawArgs[0];
  const rest = rawArgs.slice(1);

  if (command === 'init') {
    const { values } = parseArgs({ args: rest, options: { dir: { type: 'string', default: '.' } }, allowPositionals: true });
    await handleInit(values.dir);
    return;
  }

  if (command === 'auth') {
    const subcommand = rest[0];
    if (subcommand === 'save') {
      const { values, positionals } = parseArgs({
        args: rest.slice(1),
        options: {
          out: { type: 'string', default: 'auth.json' },
          headless: { type: 'boolean', default: false },
        },
        allowPositionals: true,
      });
      const targetUrl = positionals[0];
      if (!targetUrl) {
        throw new Error('Usage: democi auth save <url> [--out auth.json]');
      }
      const res = await saveAuthState({
        url: targetUrl,
        outPath: values.out,
        headless: values.headless,
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    throw new Error(`Unknown auth subcommand: ${subcommand || '(none)'}. Expected "democi auth save <url>".`);
  }

  if (command === 'run') {
    const { values, positionals } = parseArgs({
      args: rest,
      options: {
        out: { type: 'string', default: 'democi-out' },
        'no-video': { type: 'boolean', default: false },
        'no-docs': { type: 'boolean', default: false },
        'no-tour': { type: 'boolean', default: false },
        'storage-state': { type: 'string' },
        'cdp-url': { type: 'string' },
      },
      allowPositionals: true,
    });
    const specFile = positionals[0] || 'democi.yml';
    const result = await runDemoSpec(specFile, {
      outDir: values.out,
      skipVideo: values['no-video'],
      skipDocs: values['no-docs'],
      skipTour: values['no-tour'],
      storageState: values['storage-state'],
      cdpUrl: values['cdp-url'],
    });
    console.log(JSON.stringify({ ok: true, outDir: path.resolve(values.out), outputs: result.outputs }, null, 2));
    return;
  }

  if (command === 'export-bundle') {
    const { values } = parseArgs({
      args: rest,
      options: {
        in: { type: 'string', default: 'democi-out' },
        out: { type: 'string', default: 'dist-tour' },
      },
      allowPositionals: true,
    });
    const srcTour = path.join(path.resolve(values.in), 'tour');
    const dst = path.resolve(values.out);
    await copyRecursive(srcTour, dst);
    console.log(JSON.stringify({ ok: true, exported: dst }, null, 2));
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`DemoCI error: ${err.message}`);
  process.exit(1);
});
