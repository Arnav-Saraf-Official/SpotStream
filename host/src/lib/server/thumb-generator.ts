import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { THUMBNAIL_CACHE_DIR } from '@spotstream/shared';
import type { MediaItem } from '@spotstream/shared';

// Ensure cache directory exists
try {
  mkdirSync(THUMBNAIL_CACHE_DIR, { recursive: true });
} catch { /* best-effort */ }

/**
 * Generate a thumbnail for a video file using ffmpeg.
 *
 * Extracts a single frame at ~10% of the video duration (avoiding black frames at start).
 * Falls back to null if ffmpeg isn't available or fails.
 */
export async function generateVideoThumb(
  item: MediaItem,
  size: number,
): Promise<Buffer | null> {
  if (item.type !== 'video') return null;

  const cacheFile = join(THUMBNAIL_CACHE_DIR, `${item.id}_${size}.png`);

  // Return cached thumbnail if it exists
  if (existsSync(cacheFile)) {
    try {
      const { readFile } = await import('node:fs/promises');
      return await readFile(cacheFile);
    } catch {
      // Cache read failed, regenerate
    }
  }

  return new Promise((resolve) => {
    const args = [
      '-ss', '00:00:02',          // Seek to 2 seconds in
      '-i', item.path,            // Input file
      '-vframes', '1',            // Extract 1 frame
      '-vf', `scale=${size}:-1`,  // Scale to target width
      '-f', 'image2pipe',         // Output as raw image pipe
      '-vcodec', 'png',           // PNG format
      '-',                        // Output to stdout
    ];

    const ffmpeg = spawn('ffmpeg', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const chunks: Buffer[] = [];

    ffmpeg.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    ffmpeg.stderr.on('data', () => {
      // ffmpeg writes progress to stderr, ignore
    });

    ffmpeg.on('close', async (code) => {
      if (code === 0 && chunks.length > 0) {
        const buffer = Buffer.concat(chunks);

        // Cache to disk
        try {
          const { writeFile } = await import('node:fs/promises');
          await writeFile(cacheFile, buffer);
        } catch { /* cache write failed, still return the buffer */ }

        resolve(buffer);
      } else {
        resolve(null);
      }
    });

    ffmpeg.on('error', () => {
      resolve(null);
    });
  });
}

/**
 * Get video duration using ffprobe.
 * Returns duration in seconds, or null if unavailable.
 */
export async function getVideoDuration(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    const args = [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'csv=p=0',
      filePath,
    ];

    const ffprobe = spawn('ffprobe', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';

    ffprobe.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });

    ffprobe.on('close', (code) => {
      if (code === 0) {
        const duration = parseFloat(output.trim());
        resolve(isNaN(duration) ? null : duration);
      } else {
        resolve(null);
      }
    });

    ffprobe.on('error', () => {
      resolve(null);
    });
  });
}

/** Check if ffmpeg is available on the system */
export async function isFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
    ffmpeg.on('close', (code) => resolve(code === 0));
    ffmpeg.on('error', () => resolve(false));
  });
}
