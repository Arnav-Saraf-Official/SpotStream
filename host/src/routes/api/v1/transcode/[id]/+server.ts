import { error, redirect, type RequestHandler } from '@sveltejs/kit';
import { libraryStore } from '$server';
import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import { createTranscodeStream, isTranscodingAvailable, detectBrokenContainer } from '$server/transcoder';
import { incrementStreams, decrementStreams, addBytesTransferred, getStreamStats } from '$server/stream-tracker';
import { MAX_CONCURRENT_STREAMS } from '@spotstream/shared';

function isPathSafe(filePath: string, rootPath: string | null): boolean {
  if (!rootPath) return false;
  const rel = relative(rootPath, filePath);
  return !rel.startsWith('..') && !rel.startsWith('\\');
}

// Whitelist of forced decoders — prevents arbitrary ffmpeg arg injection
const ALLOWED_CODECS = new Set(['h264', 'hevc', 'mpeg4']);

export const GET: RequestHandler = async ({ params, url }) => {
  const { id } = params;
  const rawCodec = url.searchParams.get('codec');
  const codec = rawCodec && ALLOWED_CODECS.has(rawCodec) ? rawCodec : undefined;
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

  // Broken-container files (raw H.264 + garbage) don't need transcoding — the
  // file route serves a repaired, seekable MP4 (ffmpeg stream copy, cached).
  // Redirect so all requests converge on one code path with range support.
  if (detectBrokenContainer(item.path)) {
    throw redirect(307, `/api/v1/file/${id}`);
  }

  // Check ffmpeg availability
  if (!isTranscodingAvailable()) {
    error(501, 'Transcoding requires ffmpeg installed on the host');
  }

  // Concurrency limiting
  const currentStreams = getStreamStats().active;
  if (currentStreams >= MAX_CONCURRENT_STREAMS) {
    console.warn(`[transcode] 429 rejected ${id} — active streams ${currentStreams}/${MAX_CONCURRENT_STREAMS}`);
    error(429, `Too many concurrent streams. Try again later.`);
  }

  // Increment stream count
  const streamLease = incrementStreams();

  // Idempotent cleanup — must survive being called from start() AND cancel()
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    decrementStreams(streamLease);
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
    const stream = createTranscodeStream(item.path, (err) => {
      console.error(`[transcode] Error for ${item.name}: ${err.message}`);
    }, codec);

    // Wrap to track bytes for bitrate calculation.
    // The inner stream is locked by the reader created in start(), so cancel()
    // MUST go through that reader. Calling stream.cancel() directly throws
    // ERR_INVALID_STATE (ReadableStream is locked) which previously leaked the
    // stream count + ffmpeg process on every client disconnect.
    let innerReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let cancelled = false;

    const trackingStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        innerReader = stream.getReader();
        try {
          while (true) {
            const { done, value } = await innerReader.read();
            if (done) {
              cleanup();
              if (!cancelled) {
                try { controller.close(); } catch { /* already closed */ }
              }
              return;
            }
            addBytesTransferred(value.length, streamLease);
            controller.enqueue(value);
          }
        } catch (err) {
          cleanup();
          if (!cancelled) {
            try {
              controller.error(err instanceof Error ? err : new Error(String(err)));
            } catch { /* stream already cancelled */ }
          }
        }
      },
      cancel() {
        cancelled = true;
        cleanup();
        // Cancel the inner stream through its reader (it's locked) — this also
        // resolves the pending read() so the loop exits cleanly.
        if (innerReader) {
          innerReader.cancel().catch(() => {});
        } else {
          stream.cancel().catch(() => {});
        }
      },
    });

    return new Response(trackingStream, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'none',
        'Cache-Control': 'no-cache',
        'Content-Disposition': `inline; filename="${encodeURIComponent(item.name)}"`,
      },
      // If the client disconnects, the body is cancelled — handled above.
      // SvelteKit will call trackingStream.cancel() via the Response body.
    });
  } catch (err) {
    cleanup();
    throw err;
  }
};
