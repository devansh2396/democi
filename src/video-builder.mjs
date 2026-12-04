import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Locate ffmpeg executable in env override, system PATH, or standard Homebrew path.
 */
export async function findFfmpegBinary() {
  const candidates = [
    process.env.FFMPEG_PATH,
    'ffmpeg',
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ['-version'], { timeout: 4000 });
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Build deterministic FFmpeg filter expression animating smooth cubic ease-out zoom & pan into target bounding box,
 * framed inside a dark Screen-Studio-style obsidian viewport backdrop.
 */
export function buildStepZoomFilter(step, stepIndex, totalSteps, outWidth = 1280, outHeight = 800, fps = 30, holdSeconds = 2.6) {
  const frames = Math.max(30, Math.round(fps * holdSeconds));
  const holdFrames = Math.max(8, Math.round(fps * 0.4));
  const rampFrames = Math.max(12, Math.round(fps * 0.9));
  const endRamp = holdFrames + rampFrames;

  const box = step.box || {};
  const targetZoom = box.hasTargetBox ? Math.min(Math.max(Number(box.zoom) || 1.45, 1.15), 2.1) : 1.08;
  const nx = Number.isFinite(box.normCx) ? box.normCx : 0.5;
  const ny = Number.isFinite(box.normCy) ? box.normCy : 0.5;

  // Cubic ease-out: 1 - (1 - t)^3 during ramp phase for smooth Studio-grade motion
  const tExpr = `((on-${holdFrames})/${rampFrames})`;
  const easeExpr = `(1-pow(1-${tExpr}\\,3))`;
  const zoomExpr = `if(lt(on\\,${holdFrames})\\,1\\,if(lt(on\\,${endRamp})\\,1+(${(targetZoom - 1).toFixed(4)})*${easeExpr}\\,${targetZoom.toFixed(4)}))`;
  const xExpr = `max(0\\,min(iw-iw/zoom\\,${nx.toFixed(4)}*iw-iw/(2*zoom)))`;
  const yExpr = `max(0\\,min(ih-ih/zoom\\,${ny.toFixed(4)}*ih-ih/(2*zoom)))`;
  const progressRatio = ((stepIndex + 1) / Math.max(1, totalSteps)).toFixed(4);

  const innerW = outWidth >= 800 ? outWidth - 36 : outWidth;
  const innerH = outHeight >= 500 ? outHeight - 28 : outHeight;
  const padX = Math.floor((outWidth - innerW) / 2);
  const padY = Math.floor((outHeight - innerH) / 2);

  const filters = [
    `scale=${outWidth * 2}:${outHeight * 2}:force_original_aspect_ratio=increase`,
    `crop=${outWidth * 2}:${outHeight * 2}`,
    `zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${innerW}x${innerH}:fps=${fps}`,
  ];
  if (padX > 0 || padY > 0) {
    filters.push(`pad=${outWidth}:${outHeight}:${padX}:${padY}:color=0x09090b`);
    filters.push(`drawbox=x=${Math.max(0, padX - 1)}:y=${Math.max(0, padY - 1)}:w=${innerW + 2}:h=${innerH + 2}:color=0x27272a@0.95:t=1`);
  }
  filters.push(`drawbox=x=0:y=ih-5:w=iw*${progressRatio}:h=5:color=0x10B981@0.95:t=fill`);
  filters.push('setsar=1', 'format=yuv420p');
  return filters.join(',');
}

/**
 * Render an H.264 auto-zoom MP4 demo video from captured manifest screenshots using local ffmpeg.
 */
export async function buildAutoZoomVideo(manifest, outDir) {
  const ffmpeg = await findFfmpegBinary();
  if (!ffmpeg) {
    return { skipped: true, reason: 'ffmpeg binary not found in PATH or /opt/homebrew/bin/ffmpeg' };
  }
  if (!manifest.steps || manifest.steps.length === 0) {
    return { skipped: true, reason: 'No steps captured' };
  }

  const videoDir = path.join(outDir, 'video');
  const tmpClipsDir = path.join(videoDir, '.clips');
  await fs.mkdir(tmpClipsDir, { recursive: true });

  const outWidth = Number(manifest.viewport?.width) || 1280;
  const outHeight = Number(manifest.viewport?.height) || 800;
  // Ensure even dimensions required by H.264 yuv420p
  const w = outWidth % 2 === 0 ? outWidth : outWidth - 1;
  const h = outHeight % 2 === 0 ? outHeight : outHeight - 1;

  const clipPaths = [];
  try {
    for (let i = 0; i < manifest.steps.length; i += 1) {
      const step = manifest.steps[i];
      const imgPath = path.join(outDir, step.screenshot);
      const clipPath = path.join(tmpClipsDir, `clip-${String(i + 1).padStart(2, '0')}.mp4`);
      const vf = buildStepZoomFilter(step, i, manifest.steps.length, w, h, 30, 2.6);

      await execFileAsync(ffmpeg, [
        '-y',
        '-i', imgPath,
        '-vf', vf,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '21',
        '-pix_fmt', 'yuv420p',
        clipPath,
      ], { timeout: 60000 });

      clipPaths.push(clipPath);
    }

    const finalMp4 = path.join(videoDir, 'demo.mp4');
    if (clipPaths.length === 1) {
      await fs.copyFile(clipPaths[0], finalMp4);
    } else {
      const concatArgs = ['-y'];
      for (const cp of clipPaths) {
        concatArgs.push('-i', cp);
      }
      const clipSeconds = Math.max(30, Math.round(30 * 2.6)) / 30;
      const fadeDuration = 0.3;
      const chain = [];
      let prevLabel = '[0:v]';
      for (let i = 1; i < clipPaths.length; i += 1) {
        const outLabel = i === clipPaths.length - 1 ? '[vxf]' : `[xf${i}]`;
        const offset = (i * (clipSeconds - fadeDuration)).toFixed(2);
        chain.push(`${prevLabel}[${i}:v]xfade=transition=fade:duration=${fadeDuration.toFixed(2)}:offset=${offset}${outLabel}`);
        prevLabel = outLabel;
      }
      chain.push(`${prevLabel}format=yuv420p[v]`);
      concatArgs.push(
        '-filter_complex', chain.join(';'),
        '-map', '[v]',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '21',
        '-movflags', '+faststart',
        finalMp4,
      );
      await execFileAsync(ffmpeg, concatArgs, { timeout: 90000 });
    }

    const stat = await fs.stat(finalMp4);
    return { skipped: false, videoPath: finalMp4, bytes: stat.size };
  } finally {
    await fs.rm(tmpClipsDir, { recursive: true, force: true }).catch(() => {});
  }
}
