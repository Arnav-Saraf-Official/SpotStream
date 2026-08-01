import { spawn, execSync } from 'node:child_process';
import { existsSync, openSync, readSync, closeSync } from 'node:fs';

/** Path to ffmpeg — checked once at module load */
let ffmpegPath: string | null = null;

export function findFfmpeg(): string | null {
  if (ffmpegPath !== null) return ffmpegPath;

  // Common paths
  const candidates = [
    'C:\\Program Files\\ffmpeg-7.1.1-essentials_build\\bin\\ffmpeg.exe',
    'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
    'C:\\ffmpeg\\bin\\ffmpeg.exe',
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      ffmpegPath = candidate;
      return candidate;
    }
  }

  // Try PATH lookup via where command
  try {
    const found = execSync('where ffmpeg 2>nul', { encoding: 'utf-8', windowsHide: true }).trim().split('\n')[0];
    if (found && existsSync(found)) {
      ffmpegPath = found;
      return found;
    }
  } catch {
    // Not found
  }

  // Default: hope it's on PATH
  ffmpegPath = 'ffmpeg';
  return ffmpegPath;
}

/** Check if ffmpeg is available for transcoding */
export function isTranscodingAvailable(): boolean {
  return findFfmpeg() !== null;
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Detect "broken container" video files. Some anime downloads (with .mp4
 * extension) are actually MPEG-TS (HLS) transport streams with a tiny 1x1 PNG
 * decoy header. They play in Windows Media Player (its TS-aware parsers find
 * the real stream) but ffmpeg's MP4 demuxer fails with "moov atom not found"
 * and VLC/phone players refuse them. These files start with a PNG signature
 * rather than an MP4 ftyp atom.
 */
export function detectBrokenContainer(inputPath: string): boolean {
  try {
    const fd = openSync(inputPath, 'r');
    const buf = Buffer.alloc(8);
    const read = readSync(fd, buf, 0, 8, 0);
    closeSync(fd);
    return read === 8 && buf.equals(PNG_MAGIC);
  } catch {
    return false;
  }
}


// Expected decode warnings from garbage packets in broken containers — filtered
// out of the success-path stderr log so it doesn't spam the Electron console.
const BENIGN_FFMPEG_WARNINGS = [
  'error while decoding MB',
  'corrupt decoded frame',
  'Cannot use next picture',
  'Reference ',
  'Invalid NAL unit',
  'missing picture in access unit',
  'Error splitting the input into NAL',
  'left block unavailable',
  'top block unavailable',
  'sps_id ',
  'crop values invalid',
  'Invalid data found when processing input',
];

function filterBenignWarnings(stderr: string): string {
  return stderr
    .split('\n')
    .filter((line) => !BENIGN_FFMPEG_WARNINGS.some((w) => line.includes(w)))
    .join('\n')
    .trim();
}

/**
 * Create a ReadableStream that produces a playable H.264 MP4 from a video file.
 * Uses fragmented MP4 for immediate playback (no need to wait for entire file).
 *
 * For "broken container" files (MPEG-TS/HLS streams behind a PNG decoy header,
 * detected by PNG magic) the stream is REMUXED with `-c:v copy -c:a copy` —
 * the underlying H.264 + AAC are already the right codecs, so this takes ~1s
 * for a 25-min episode with no quality loss, and it keeps the audio track
 * (demuxing as raw h264 would drop it).
 *
 * For normal containers the stream is transcoded to H.264 + AAC.
 *
 * @param inputPath - Absolute path to the source video file
 * @param onError - Called if ffmpeg fails
 * @param forceDecoder - Optional: force a specific input video decoder
 *   (e.g. 'h264', 'hevc', 'mpeg4'). Only applies to the transcode path.
 */
export function createTranscodeStream(
  inputPath: string,
  onError?: (err: Error) => void,
  forceDecoder?: string,
): ReadableStream<Uint8Array> {
  const ffmpeg = findFfmpeg();

  const broken = detectBrokenContainer(inputPath);

  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'warning',
  ];

  if (broken) {
    // These files are actually MPEG-TS (HLS) streams behind a PNG decoy header.
    // Demux as a transport stream so BOTH the H.264 video and AAC audio are
    // found, then remux with stream copy — lossless and near-instant.
    args.push(
      '-err_detect', 'ignore_err',
      '-fflags', '+discardcorrupt',
      '-f', 'mpegts', '-i', inputPath,
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-c:v', 'copy',
      '-c:a', 'copy',
    );
  } else {
    // Normal container — probe deeply so unusual muxing is detected correctly
    args.push('-analyzeduration', '100M', '-probesize', '100M');

    // Force a specific input decoder (placed BEFORE -i to apply to input)
    if (forceDecoder) {
      args.push('-c:v', forceDecoder);
      args.push('-f', 'mp4');
    }

    args.push('-i', inputPath);

    // Output encoding — H.264 + AAC
    args.push(
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '128k',
    );
  }

  // Fragmented MP4 for instant streaming
  args.push(
    '-movflags', '+frag_keyframe+empty_moov+faststart',
    '-f', 'mp4',
    'pipe:1',
  );

  const proc = spawn(ffmpeg!, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let destroyed = false;

  // Collect stderr for error reporting
  let stderr = '';
  proc.stderr?.on('data', (data: Buffer) => {
    stderr += data.toString();
  });

  return new ReadableStream<Uint8Array>({
    start(controller) {
      proc.stdout?.on('data', (chunk: Buffer) => {
        if (!destroyed) {
          controller.enqueue(new Uint8Array(chunk));
        }
      });

      proc.stdout?.on('end', () => {
        if (!destroyed) {
          controller.close();
        }
      });

      proc.on('error', (err: Error) => {
        if (!destroyed) {
          destroyed = true;
          controller.error(err);
          onError?.(err);
        }
      });

      proc.on('close', (code) => {
        if (!destroyed) {
          if (code !== 0 && code !== null) {
            console.error(`[transcode] ffmpeg exited with code ${code}:\n${stderr.slice(-1000)}`);
            destroyed = true;
            const err = new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`);
            controller.error(err);
            onError?.(err);
          } else {
            // Success or signal-killed — log any unexpected warnings
            // controller.close() already called by stdout.end handler above
            const filtered = filterBenignWarnings(stderr);
            if (filtered) {
              console.warn(`[transcode] ffmpeg stderr:\n${filtered.slice(-500)}`);
            }
          }
        }
      });
    },

    cancel() {
      destroyed = true;
      proc.kill();
    },
  });
}
