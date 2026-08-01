import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { stat, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { detectBrokenContainer, findFfmpeg } from './transcoder';

const cacheDir = join(homedir(), '.spotstream', 'cache');

// Bump when the repair OUTPUT format changes so stale cache entries from
// older builds are ignored and re-repaired.
const REPAIR_VERSION = 'v3';

// In-flight repair jobs keyed by source path — prevents duplicate ffmpeg runs
// when two clients request the same broken file at the same time.
const inflight = new Map<string, Promise<RepairedFile | null>>();

export interface RepairedFile {
  /** Absolute path to the repaired (valid MP4) file on disk */
  path: string;
  /** Size of the repaired file in bytes */
  size: number;
}

/**
 * Return a repaired (valid MP4) version of a broken-container file.
 *
 * "Broken container" files (see transcoder.detectBrokenContainer) are actually
 * MPEG-TS (HLS) transport streams mislabeled as .mp4 behind a 1x1 PNG decoy
 * header — that's why standard MP4 demuxers fail ("moov atom not found") while
 * Windows Media Player plays them (its TS-aware parsers find the real stream).
 *
 * We demux as MPEG-TS and remux with full stream copy (`-c:v copy -c:a copy`):
 * the underlying H.264 video and AAC audio are already the right codecs, so
 * the repair is LOSSLESS and takes ~1s for a 25-min episode. The result is a
 * complete, seekable MP4 with faststart (moov at the front), cached under
 * ~/.spotstream/cache and served with byte-range support.
 *
 * Returns null if the source isn't broken or the repair fails.
 */
export async function getRepairedFile(sourcePath: string): Promise<RepairedFile | null> {
  if (!detectBrokenContainer(sourcePath)) return null;

  const existing = inflight.get(sourcePath);
  if (existing) return existing;

  const job = (async (): Promise<RepairedFile | null> => {
    try {
      const srcStat = await stat(sourcePath);
      const hash = createHash('sha1').update(sourcePath).digest('hex').slice(0, 16);
      const outPath = join(cacheDir, `${REPAIR_VERSION}-${hash}-${srcStat.size}-${srcStat.mtimeMs}.mp4`);

      // Already repaired + cached?
      if (existsSync(outPath)) {
        const s = await stat(outPath);
        if (s.size > 0) return { path: outPath, size: s.size };
      }

      const ffmpeg = findFfmpeg();
      if (!ffmpeg) return null;
      mkdirSync(cacheDir, { recursive: true });

      // Write to a temp file and rename on success — a partially-written file
      // from an interrupted repair must never be served as a valid cache entry.
      const tmpPath = `${outPath}.tmp`;
      try { await unlink(tmpPath); } catch { /* no stale temp */ }

      // Demux as MPEG-TS so BOTH video and audio are found, then remux with
      // stream copy — the codecs are already H.264 + AAC, so this is lossless
      // and near-instant. -err_detect ignore_err + discardcorrupt let ffmpeg
      // skip the junk regions (PNG decoy / corrupt TS packets at boundaries)
      // instead of aborting. `0:a:0?` keeps files that have no audio working.
      const args: string[] = [
        '-hide_banner',
        '-loglevel', 'error',
        '-y',
        '-err_detect', 'ignore_err',
        '-fflags', '+discardcorrupt',
        '-f', 'mpegts',
        '-i', sourcePath,
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-c:v', 'copy',
        '-c:a', 'copy',
        '-movflags', '+faststart',
        '-f', 'mp4',
        tmpPath,
      ];

      const exitCode = await new Promise<number | null>((resolve) => {
        const proc = spawn(ffmpeg, args, {
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true,
        });
        let stderr = '';
        proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });
        proc.on('error', () => resolve(null));
        proc.on('close', (code) => {
          if (code !== 0 && code !== null) {
            console.error(`[repair] ffmpeg exit ${code} for ${sourcePath}:\n${stderr.slice(-500)}`);
          }
          resolve(code);
        });
      });

      if (exitCode !== 0) return null;

      // Atomic rename — only a complete repair ever becomes a cache entry
      await rename(tmpPath, outPath);
      const outStat = await stat(outPath);
      return outStat.size > 0 ? { path: outPath, size: outStat.size } : null;
    } catch (err) {
      console.error(`[repair] failed for ${sourcePath}:`, err);
      return null;
    } finally {
      inflight.delete(sourcePath);
    }
  })();

  inflight.set(sourcePath, job);
  return job;
}
