import { json } from '@sveltejs/kit';
import { PlaybackUpdateSchema } from '@spotstream/shared';
import type { RequestHandler } from './$types';
import type { PlaybackState } from '@spotstream/shared';

// In-memory playback state store (per-session, per-item)
const playbackStates = new Map<string, PlaybackState>();

export const GET: RequestHandler = async ({ url }) => {
  const itemId = url.searchParams.get('itemId');

  if (itemId && playbackStates.has(itemId)) {
    return json({
      success: true,
      data: playbackStates.get(itemId)!,
      timestamp: new Date().toISOString(),
    });
  }

  return json({
    success: true,
    data: null,
    timestamp: new Date().toISOString(),
  });
};

export const POST: RequestHandler = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = PlaybackUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return json(
        {
          success: false,
          error: { code: 'INVALID_PARAMS', message: parsed.error.message },
          timestamp: new Date().toISOString(),
        },
        { status: 400 },
      );
    }

    const state: PlaybackState = {
      itemId: parsed.data.itemId,
      position: parsed.data.position,
      duration: parsed.data.duration ?? 0,
      playing: parsed.data.playing ?? false,
      volume: parsed.data.volume ?? 1,
      playbackRate: parsed.data.playbackRate ?? 1,
      subtitleTrack: parsed.data.subtitleTrack ?? null,
      lastUpdated: new Date().toISOString(),
    };

    playbackStates.set(state.itemId, state);

    return json({
      success: true,
      data: state,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return json(
      {
        success: false,
        error: { code: 'PARSE_ERROR', message: 'Invalid request body' },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  }
};
