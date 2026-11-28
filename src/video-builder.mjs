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
 * Build deterministic FFmpeg filter expression animating smooth zoom & pan into target bounding box.
 */
export function buildStepZoomFilter(step, stepIndex, totalSteps, outWidth = 1280, outHeight = 800, fps = 30, holdSeconds = 2.6) {
  const frames = Math.max(30, Math.round(fps * holdSeconds));
  const holdFrames = Math.max(8, Math.round(fps * 0.45));
  const rampFrames = Math.max(12, Math.round(fps * 0.85));
  const endRamp = holdFrames + rampFrames;

  const box = step.box || {};
  const targetZoom = box.hasTargetBox ? Math.min(Math.max(Number(box.zoom) || 1.45, 1.15), 2.1) : 1.08;
  const nx = Number.isFinite(box.normCx) ? box.normCx : 0.5;
  const ny = Number.isFinite(box.normCy) ? box.normCy : 0.5;

  const zoomExpr = `if(lt(on\\,${holdFrames})\\,1\\,if(lt(on\\,${endRamp})\\,1+(${(targetZoom - 1).toFixed(4)})*(on-${holdFrames})/${rampFrames}\\,${targetZoom.toFixed(4)}))`;
  const xExpr = `max(0\\,min(iw-iw/zoom\\,${nx.toFixed(4)}*iw-iw/(2*zoom)))`;
  const yExpr = `max(0\\,min(ih-ih/zoom\\,${ny.toFixed(4)}*ih-ih/(2*zoom)))`;
  const progressRatio = ((stepIndex + 1) / Math.max(1, totalSteps)).toFixed(4);

  return [
    `scale=${outWidth * 2}:${outHeight * 2}:force_original_aspect_ratio=increase`,
    `crop=${outWidth * 2}:${outHeight * 2}`,
    `zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${outWidth}x${outHeight}:fps=${fps}`,
    `drawbox=x=0:y=ih-5:w=iw*${progressRatio}:h=5:color=0x10B981@0.95:t=fill`,
    'format=yuv420p',
  ].join(',');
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
      const streams = clipPaths.map((_, idx) => `[${idx}:v]`).join('');
      concatArgs.push(
        '-filter_complex', `${streams}concat=n=${clipPaths.length}:v=1:a=0,format=yuv420p[v]`,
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
