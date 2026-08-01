import { error, type RequestHandler } from '@sveltejs/kit';
import { libraryStore } from '$server';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { STREAM_CHUNK_SIZE, VIDEO_MIMES, MAX_CONCURRENT_STREAMS } from '@spotstream/shared';
import { extname, relative } from 'node:path';
import { incrementStreams, decrementStreams, addBytesTransferred, getStreamStats } from '$server/stream-tracker';
import { detectBrokenContainer } from '$server/transcoder';
import { getRepairedFile } from '$server/repair-cache';

/** Validate that a file path is within the library root */
function isPathSafe(filePath: string, rootPath: string | null): boolean {
  if (!rootPath) return false;
  const rel = relative(rootPath, filePath);
  return !rel.startsWith('..') && !rel.startsWith('\\');
}

export const GET: RequestHandler = async ({ params, request }) => {
  const { id } = params;
  const item = libraryStore.getById(id);

  if (!item) {
    error(404, `File not found: ${id}`);
  }

  // Validate path is within the library root
  const rootPath = libraryStore.getRootPath();
  if (!isPathSafe(item.path, rootPath)) {
    error(403, `Access denied`);
  }

  if (!existsSync(item.path)) {
    error(404, `File no longer exists on disk: ${item.path}`);
  }

  // Concurrency limiting — checked BEFORE incrementing to avoid leaks
  const currentStreams = getStreamStats().active;
  if (currentStreams >= MAX_CONCURRENT_STREAMS) {
    console.warn(`[file] 429 rejected ${id} — active streams ${currentStreams}/${MAX_CONCURRENT_STREAMS}`);
    error(429, `Too many concurrent streams. Try again later.`);
  }

  const fileStat = await stat(item.path);
  const ext = extname(item.path).slice(1).toLowerCase();
  const contentType = VIDEO_MIMES[ext] ?? item.mime ?? 'application/octet-stream';

  // Broken-container files (raw H.264 + garbage, e.g. anime downloads) can't be
  // demuxed directly — repair them once with ffmpeg stream copy into a valid,
  // seekable MP4 (cached on disk) and serve THAT instead. This also makes
  // seeking work, which a streaming remux cannot.
  let servePath = item.path;
  let serveSize = fileStat.size;
  if (detectBrokenContainer(item.path)) {
    const repaired = await getRepairedFile(item.path);
    if (repaired) {
      servePath = repaired.path;
      serveSize = repaired.size;
    } else {
      console.error(`[file] repair failed for ${item.name} — serving raw (will be unplayable)`);
    }
  }

  // Increment AFTER all validation passes
  const streamLease = incrementStreams();

  const cleanup = () => {
    decrementStreams(streamLease);
    // Notify WS clients of stream count change — lazy import OK
    import('$server/ws-server').then(({ notifyStreamStats }) => {
      const stats = getStreamStats();
      notifyStreamStats(stats.active, stats.bitrate);
    }).catch(() => {});
  };

  // Notify on stream start
  import('$server/ws-server').then(({ notifyStreamStats }) => {
    const stats = getStreamStats();
    notifyStreamStats(stats.active, stats.bitrate);
  }).catch(() => {});

  try {
    // ─── Range request support ────────────────────────────
    const rangeHeader = request.headers.get('range');

    if (rangeHeader) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + STREAM_CHUNK_SIZE, serveSize - 1);

      if (start >= serveSize) {
        // Don't call cleanup() here — the catch block handles it
        error(416, 'Range Not Satisfiable');
      }

      const chunkSize = end - start + 1;
      const stream = createReadStream(servePath, { start, end });

      const readableStream = new ReadableStream({
        start(controller) {
          stream.on('data', (chunk: Buffer) => {
            addBytesTransferred(chunk.length, streamLease);
            controller.enqueue(new Uint8Array(chunk));
          });
          stream.on('end', () => { controller.close(); cleanup(); });
          stream.on('error', (err: Error) => { controller.error(err); cleanup(); });
        },
        cancel() {
          stream.destroy();
          cleanup();
        },
      });

      return new Response(readableStream, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${serveSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize.toString(),
          'Content-Type': contentType,
          'Content-Disposition': `inline; filename="${encodeURIComponent(item.name)}"`,
        },
      });
    }

    // ─── Full file (non-range) ────────────────────────────
    const stream = createReadStream(servePath);
    const readableStream = new ReadableStream({
      start(controller) {
        stream.on('data', (chunk: Buffer) => {
          addBytesTransferred(chunk.length, streamLease);
          controller.enqueue(new Uint8Array(chunk));
        });
        stream.on('end', () => { controller.close(); cleanup(); });
        stream.on('error', (err: Error) => { controller.error(err); cleanup(); });
      },
      cancel() {
        stream.destroy();
        cleanup();
      },
    });

    return new Response(readableStream, {
      status: 200,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Length': serveSize.toString(),
        'Content-Type': contentType,
        'Content-Disposition': `inline; filename="${encodeURIComponent(item.name)}"`,
      },
    });
  } catch (e) {
    cleanup();
    throw e;
  }
};
