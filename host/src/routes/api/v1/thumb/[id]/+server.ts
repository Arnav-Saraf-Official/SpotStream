import { error, type RequestHandler } from '@sveltejs/kit';
import { libraryStore } from '$server';
import { existsSync, createReadStream, mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { THUMBNAIL_CACHE_DIR } from '@spotstream/shared';
import { generateVideoThumb } from '$server/thumb-generator';

// Ensure thumbnail cache directory exists
try {
  mkdirSync(THUMBNAIL_CACHE_DIR, { recursive: true });
} catch { /* best-effort */ }

export const GET: RequestHandler = async ({ params, url }) => {
  const { id } = params;
  const size = parseInt(url.searchParams.get('size') ?? '256', 10);
  const clampedSize = Math.min(Math.max(size, 32), 1024);

  const item = libraryStore.getById(id);
  if (!item) {
    error(404, `Item not found: ${id}`);
  }

  // Check disk cache first
  const cacheFile = join(THUMBNAIL_CACHE_DIR, `${id}_${clampedSize}.png`);

  if (existsSync(cacheFile)) {
    const fileStat = await stat(cacheFile);
    const stream = createReadStream(cacheFile);
    const readable = new ReadableStream({
      start(ctrl) {
        stream.on('data', (chunk: Buffer) => ctrl.enqueue(new Uint8Array(chunk)));
        stream.on('end', () => ctrl.close());
      },
      cancel() { stream.destroy(); },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': fileStat.size.toString(),
        'Cache-Control': 'public, max-age=86400',
      },
    });
  }

  // Try ffmpeg thumbnail generation for videos
  if (item.type === 'video') {
    try {
      const buffer = await generateVideoThumb(item, clampedSize);
      if (buffer) {
        return new Response(new Uint8Array(buffer), {
          headers: {
            'Content-Type': 'image/png',
            'Content-Length': buffer.length.toString(),
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }
    } catch {
      // ffmpeg failed, fall through to SVG placeholder
    }
  }

  // Try to serve images directly (small preview)
  if (item.type === 'image' && existsSync(item.path)) {
    try {
      const { readFile } = await import('node:fs/promises');
      const buffer = await readFile(item.path);
      return new Response(new Uint8Array(buffer), {
        headers: {
          'Content-Type': item.mime,
          'Content-Length': buffer.length.toString(),
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } catch {
      // fall through to SVG
    }
  }

  // Generate a placeholder SVG thumbnail based on media type
  const icon = getIconForType(item.type);
  const color = getColorForType(item.type);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${clampedSize}" height="${clampedSize}" viewBox="0 0 256 256">
    <rect width="256" height="256" fill="${color}" rx="16"/>
    <text x="128" y="128" text-anchor="middle" dominant-baseline="central" font-size="64" fill="rgba(255,255,255,0.7)" font-family="system-ui">${icon}</text>
  </svg>`;

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};

function getIconForType(type: string): string {
  switch (type) {
    case 'video': return '🎬';
    case 'audio': return '🎵';
    case 'image': return '🖼️';
    case 'document': return '📄';
    case 'folder': return '📁';
    default: return '📎';
  }
}

function getColorForType(type: string): string {
  switch (type) {
    case 'video': return '#1e293b';
    case 'audio': return '#18181b';
    case 'image': return '#0f172a';
    case 'document': return '#1c1917';
    case 'folder': return '#172554';
    default: return '#18181b';
  }
}
