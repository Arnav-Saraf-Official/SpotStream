import { json } from '@sveltejs/kit';
import { libraryStore } from '$server';
import { getVideoDuration } from '$server/thumb-generator';
import type { RequestHandler } from './$types';
import type { MediaItem } from '@spotstream/shared';

export const GET: RequestHandler = async ({ params }) => {
  const { id } = params;
  const item = libraryStore.getById(id);

  if (!item) {
    return json(
      {
        success: false,
        error: { code: 'NOT_FOUND', message: `Item ${id} not found` },
        timestamp: new Date().toISOString(),
      },
      { status: 404 },
    );
  }

  // Try to get duration via ffprobe if it's video/audio and missing
  let duration = item.duration;
  if ((item.type === 'video' || item.type === 'audio') && !duration) {
    try {
      const d = await getVideoDuration(item.path);
      if (d !== null) {
        duration = d;
      }
    } catch {
      // ffprobe not available
    }
  }

  const info: MediaItem & { streamUrl: string; thumbUrl: string } = {
    ...item,
    duration,
    streamUrl: `/api/v1/file/${item.id}`,
    thumbUrl: `/api/v1/thumb/${item.id}?size=512`,
  };

  return json({
    success: true,
    data: info,
    timestamp: new Date().toISOString(),
  });
};
