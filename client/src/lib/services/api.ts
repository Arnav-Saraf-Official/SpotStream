import type {
  ApiResponse,
  Library,
  FolderDetail,
  SystemStatus,
  SearchResult,
  MediaType,
} from '@spotstream/shared';
import { API_PREFIX } from '@spotstream/shared';

type ApiResult<T> = { success: true; data: T } | { success: false; error: string };

/** Get the configured server URL, defaulting to current origin (works in dev with Vite proxy) */
export function getServerUrl(): string {
  try {
    const stored = localStorage.getItem('spotstream_host');
    if (stored) return stored.replace(/\/+$/, '');
  } catch { /* localStorage unavailable */ }
  return window.location.origin.replace(/\/+$/, '');
}

/** Set the server URL for all future API/WS calls */
export function setServerUrl(url: string): void {
  try {
    localStorage.setItem('spotstream_host', url);
  } catch { /* localStorage unavailable */ }
}

export class ApiClient {
  private get baseUrl(): string {
    return getServerUrl();
  }

  private async get<T>(path: string): Promise<ApiResult<T>> {
    const url = `${this.baseUrl}${path}`;
    console.log(`[API] GET ${url}`);
    try {
      const res = await fetch(url);
      console.log(`[API] ← ${res.status} ${res.statusText} (${url})`);
      const text = await res.text();
      console.log(`[API] body (first 500 chars):`, text.substring(0, 500));
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        console.error(`[API] Invalid JSON response from ${url}:`, text.substring(0, 200));
        return { success: false, error: `Invalid JSON from server (HTTP ${res.status})` };
      }
      const data = json as { success?: boolean; data?: T; error?: { message?: string } };
      if (data.success) return { success: true, data: data.data as T };
      return { success: false, error: data.error?.message ?? 'Unknown error' };
    } catch (err) {
      console.error(`[API] Network error for ${url}:`, err instanceof Error ? err.message : err);
      return { success: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  }

  /** Generic GET — exposed for stores that need direct API access */
  async getRaw<T>(path: string): Promise<ApiResult<T>> {
    return this.get<T>(path);
  }

  /** Fetch the full library tree */
  async getLibrary(): Promise<ApiResult<Library>> {
    return this.get<Library>(`${API_PREFIX}/library`);
  }

  /** Fetch a single folder with its children and breadcrumbs */
  async getFolder(id: string): Promise<ApiResult<FolderDetail>> {
    return this.get<FolderDetail>(`${API_PREFIX}/folder/${id}`);
  }

  /** Get system status */
  async getSystem(): Promise<ApiResult<SystemStatus>> {
    return this.get<SystemStatus>(`${API_PREFIX}/system`);
  }

  /** Search the library */
  async search(query: string, limit?: number, types?: MediaType[]): Promise<ApiResult<{ query: string; results: SearchResult[]; total: number }>> {
    const params = new URLSearchParams({ q: query });
    if (limit) params.set('limit', String(limit));
    if (types?.length) params.set('types', types.join(','));
    return this.get(`${API_PREFIX}/search?${params}`);
  }

  /** Get thumbnail URL for an item */
  getThumbUrl(id: string, size = 256): string {
    return `${this.baseUrl}${API_PREFIX}/thumb/${id}?size=${size}`;
  }

  /** Get streaming URL for a file */
  getStreamUrl(id: string): string {
    return `${this.baseUrl}${API_PREFIX}/file/${id}`;
  }

  /** Get transcoding URL for a file (H.264 guaranteed output) */
  getTranscodeUrl(id: string, codec?: string): string {
    const base = `${this.baseUrl}${API_PREFIX}/transcode/${id}`;
    return codec ? `${base}?codec=${codec}` : base;
  }
}

/** Default API client */
export const api = new ApiClient();
