import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Generate a self-contained annotated Markdown documentation guide (Mintlify / GitBook / GitHub ready).
 */
export async function buildDocsMarkdown(manifest, outDir) {
  const docsDir = path.join(outDir, 'docs');
  const assetsDir = path.join(docsDir, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  const docSteps = [];
  const lines = [
    `# ${manifest.name}`,
    '',
    manifest.description,
    '',
    `> Auto-generated from Playwright UI state via \`DemoCI\` on \`${manifest.generatedAt}\`.`,
    '',
    '## Quick Navigation',
    '',
  ];

  for (const step of manifest.steps) {
    const baseName = path.basename(step.screenshot);
    await fs.copyFile(path.join(outDir, step.screenshot), path.join(assetsDir, baseName));
    const relImg = path.posix.join('assets', baseName);
    docSteps.push({
      index: step.index,
      id: step.id,
      title: step.title,
      description: step.description,
      selector: step.selector,
      image: relImg,
    });
    lines.push(`${step.index}. [${step.title}](#step-${step.index}-${step.id})`);
  }

  lines.push('', '---', '');

  for (const s of docSteps) {
    lines.push(`### Step ${s.index}: ${s.title} {#step-${s.index}-${s.id}}`, '');
    if (s.description) {
      lines.push(s.description, '');
    }
    if (s.selector) {
      lines.push(`- **Target UI Selector:** \`${s.selector}\``, '');
    }
    lines.push(`![${s.title}](${s.image})`, '');
  }

  const guidePath = path.join(docsDir, 'guide.md');
  await fs.writeFile(guidePath, `${lines.join('\n')}`, 'utf-8');

  const summaryPath = path.join(docsDir, 'manifest-summary.json');
  await fs.writeFile(
    summaryPath,
    `${JSON.stringify({ name: manifest.name, generatedAt: manifest.generatedAt, steps: docSteps }, null, 2)}\n`,
    'utf-8',
  );

  return { docsDir, guidePath, summaryPath };
}
