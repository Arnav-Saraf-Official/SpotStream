/** Format bytes into human-readable size string */
export function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/** Format seconds into m:ss or h:mm:ss */
export function formatDuration(secs: number): string {
  if (!secs || secs <= 0) return '0:00';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Format ISO date string to locale string */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

/** Format bitrate */
export function formatBitrate(bps: number): string {
  if (bps === 0) return '0 bps';
  const units = ['bps', 'Kbps', 'Mbps'];
  const i = Math.floor(Math.log(bps) / Math.log(1000));
  return `${(bps / Math.pow(1000, i)).toFixed(1)} ${units[i]}`;
}

/** Format uptime seconds into human-readable */
export function formatUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
