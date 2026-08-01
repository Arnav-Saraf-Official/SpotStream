import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

export interface HostSettingsData {
  hotspotName: string;
  hotspotPassword: string;
  port: number;
  theme: 'dark' | 'darker';
  internetSharing: boolean;
  rootFolder: string | null;
}

const DEFAULT_SETTINGS: HostSettingsData = {
  hotspotName: 'SpotStream',
  hotspotPassword: '',
  port: 3000,
  theme: 'dark',
  internetSharing: false,
  rootFolder: null,
};

/** Path to the persistent settings JSON file */
function getConfigPath(): string {
  const dir = join(homedir(), '.spotstream');
  return join(dir, 'settings.json');
}

class SettingsStore {
  private settings: HostSettingsData;
  private configPath: string;
  private loaded = false;

  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.configPath = getConfigPath();
  }

  /** Load settings from disk. Returns the loaded settings. */
  async load(): Promise<HostSettingsData> {
    if (this.loaded) return this.settings;

    try {
      const data = await readFile(this.configPath, 'utf-8');
      const parsed = JSON.parse(data);

      // Merge with defaults to fill in any missing keys
      this.settings = { ...DEFAULT_SETTINGS, ...parsed };
      this.loaded = true;
    } catch {
      // File doesn't exist or is corrupt — use defaults
      this.settings = { ...DEFAULT_SETTINGS };
      this.loaded = true;
    }

    return this.settings;
  }

  /** Get current settings (in-memory, may not include disk-persisted changes yet if not loaded) */
  getAll(): HostSettingsData {
    // If not loaded, return defaults (load() should be called first)
    return { ...this.settings };
  }

  /** Update one or more settings and persist to disk */
  async update(partial: Partial<HostSettingsData>): Promise<HostSettingsData> {
    // Ensure loaded first
    if (!this.loaded) await this.load();

    this.settings = { ...this.settings, ...partial };
    await this.persist();
    return { ...this.settings };
  }

  /** Persist current settings to disk */
  private async persist(): Promise<void> {
    try {
      const dir = dirname(this.configPath);
      await mkdir(dir, { recursive: true });
      await writeFile(this.configPath, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch (err) {
      console.error('[settings-store] Failed to persist settings:', err);
    }
  }

  /** Get a single setting value */
  get<K extends keyof HostSettingsData>(key: K): HostSettingsData[K] {
    return this.settings[key];
  }

  /** Set a single setting value and persist */
  async set<K extends keyof HostSettingsData>(key: K, value: HostSettingsData[K]): Promise<void> {
    if (!this.loaded) await this.load();
    this.settings[key] = value;
    await this.persist();
  }
}

/** Singleton settings store */
export const settingsStore = new SettingsStore();
