import { z } from 'zod';

// ─── Media type enum ────────────────────────────────────────

export const MediaTypeSchema = z.enum([
  'folder',
  'video',
  'audio',
  'image',
  'document',
  'other',
]);

// ─── Media item ─────────────────────────────────────────────

export const MediaItemSchema: z.ZodType<import('../types/index.js').MediaItem> = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  type: MediaTypeSchema,
  path: z.string().min(1),
  parentId: z.string().uuid().nullable(),
  size: z.number().int().nonnegative(),
  mime: z.string(),
  thumbnailId: z.string().uuid().nullable(),
  duration: z.number().positive().nullable(),
  lastModified: z.string().datetime(),
  hash: z.string().nullable(),
  children: z.lazy(() => z.array(MediaItemSchema).nullable()),
}) as z.ZodType<import('../types/index.js').MediaItem>;

// ─── Search query ───────────────────────────────────────────

export const SearchQuerySchema = z.object({
  q: z.string().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  types: z.array(MediaTypeSchema).optional(),
});

// ─── Folder params ──────────────────────────────────────────

export const FolderParamsSchema = z.object({
  id: z.string().uuid(),
});

// ─── File params ────────────────────────────────────────────

export const FileParamsSchema = z.object({
  id: z.string().uuid(),
});

// ─── Thumbnail params ───────────────────────────────────────

export const ThumbnailParamsSchema = z.object({
  id: z.string().uuid(),
  size: z.coerce.number().int().min(32).max(1024).optional().default(256),
});

// ─── Host settings ──────────────────────────────────────────

export const HostSettingsSchema = z.object({
  hotspotName: z.string().min(1).max(32).default('SpotStream'),
  hotspotPassword: z.string().min(8).max(63).default(''),
  port: z.number().int().min(1024).max(65535).default(3000),
  theme: z.enum(['dark', 'darker']).default('dark'),
  internetSharing: z.boolean().default(false),
  rootFolder: z.string().nullable().default(null),
});

// ─── Playback update ────────────────────────────────────────

export const PlaybackUpdateSchema = z.object({
  itemId: z.string().uuid(),
  position: z.number().nonnegative(),
  duration: z.number().positive().optional(),
  playing: z.boolean().optional(),
  volume: z.number().min(0).max(1).optional(),
  playbackRate: z.number().min(0.25).max(4).optional(),
  subtitleTrack: z.string().nullable().optional(),
});

// ─── API response wrappers ──────────────────────────────────

export const ApiResponseSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
    timestamp: z.string().datetime(),
  });

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
  timestamp: z.string().datetime(),
});
