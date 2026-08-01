// Shared package index tests (compile-time only)
import type { MediaItem, Library, SystemStatus, ApiResponse, SearchResult } from './types/index.js';
import { MediaItemSchema, SearchQuerySchema, HostSettingsSchema } from './schemas/index.js';
import { API_VERSION, API_PREFIX, DEFAULT_PORT, EXTENSION_TO_TYPE } from './constants/index.js';

// Verify types are re-exported
const _types: { MediaItem: MediaItem; Library: Library; SystemStatus: SystemStatus } = {} as any;
const _schemas = { MediaItemSchema, SearchQuerySchema, HostSettingsSchema };
const _constants = { API_VERSION, API_PREFIX, DEFAULT_PORT, EXTENSION_TO_TYPE };
