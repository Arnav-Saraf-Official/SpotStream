import type { MediaItem, MediaId, Library, SearchResult, MediaType } from '@spotstream/shared';

/** In-memory indexed library store. Separate from scanning. */
class LibraryStore {
  /** Flat map of all items by ID for O(1) lookup */
  private items = new Map<MediaId, MediaItem>();

  /** Root-level items (children of the root folder) */
  private rootChildren: MediaItem[] = [];

  /** Children index: parentId → child IDs for fast tree traversal */
  private childrenIndex = new Map<MediaId | null, MediaId[]>();

  /** Root folder path */
  private rootPath: string | null = null;

  /** Root folder name */
  private rootName = 'Library';

  /** Last scan timestamp */
  private lastScanned: string | null = null;

  /** Index by name (lowercase) for searching */
  private nameIndex = new Map<string, MediaId[]>();

  // ─── Setters ─────────────────────────────────────────────

  setRootPath(path: string, name?: string): void {
    this.rootPath = path;
    if (name) this.rootName = name;
  }

  getRootPath(): string | null {
    return this.rootPath;
  }

  // ─── Replace entire library (after full scan) ────────────

  replace(items: MediaItem[]): void {
    this.items.clear();
    this.childrenIndex.clear();
    this.nameIndex.clear();
    this.rootChildren = [];

    // Index all items flat
    for (const item of items) {
      this.indexItem(item);
    }

    // Set root children (items with null parentId)
    this.rootChildren = this.childrenIndex.get(null)?.map((id) => this.items.get(id)!).filter(Boolean) ?? [];

    this.lastScanned = new Date().toISOString();
  }

  // ─── Add / update a single item ──────────────────────────

  upsert(item: MediaItem): void {
    // Remove old version from indexes
    const existing = this.items.get(item.id);
    if (existing) {
      this.removeFromIndexes(existing);
    }

    this.indexItem(item);

    // Rebuild root children list
    this.rootChildren = this.childrenIndex.get(null)?.map((id) => this.items.get(id)!).filter(Boolean) ?? [];
  }

  // ─── Remove an item ──────────────────────────────────────

  remove(id: MediaId): void {
    const item = this.items.get(id);
    if (!item) return;

    this.removeFromIndexes(item);
    this.items.delete(id);

    // Also remove all children recursively
    const childIds = this.childrenIndex.get(id) ?? [];
    for (const childId of [...childIds]) {
      this.remove(childId);
    }
    this.childrenIndex.delete(id);

    // Rebuild root children
    this.rootChildren = this.childrenIndex.get(null)?.map((id) => this.items.get(id)!).filter(Boolean) ?? [];
  }

  // ─── Queries ─────────────────────────────────────────────

  /** Get the full library tree */
  getLibrary(): Library {
    return {
      name: this.rootName,
      rootPath: this.rootPath ?? '',
      children: this.buildTree(null),
      lastScanned: this.lastScanned,
      totalItems: this.items.size,
      totalSize: Array.from(this.items.values()).reduce((s, i) => s + i.size, 0),
    };
  }

  /** Get a single item by ID */
  getById(id: MediaId): MediaItem | undefined {
    return this.items.get(id);
  }

  /** Get children of a folder, building full tree */
  getChildren(parentId: MediaId | null): MediaItem[] {
    const childIds = this.childrenIndex.get(parentId) ?? [];
    return childIds
      .map((id) => this.items.get(id))
      .filter((item): item is MediaItem => !!item)
      .sort((a, b) => {
        // Folders first, then alphabetical
        if (a.type === 'folder' && b.type !== 'folder') return -1;
        if (a.type !== 'folder' && b.type === 'folder') return 1;
        return a.name.localeCompare(b.name);
      });
  }

  /** Build recursive tree from a parent */
  buildTree(parentId: MediaId | null): MediaItem[] {
    return this.getChildren(parentId).map((item) => {
      if (item.type === 'folder') {
        return { ...item, children: this.buildTree(item.id) };
      }
      return { ...item, children: null };
    });
  }

  /** Fuzzy search across all items */
  search(query: string, limit = 50, types?: MediaType[]): SearchResult[] {
    const q = query.toLowerCase();
    const results: SearchResult[] = [];

    for (const [_, item] of this.items) {
    if (types && !types.includes(item.type)) continue;

      const name = item.name.toLowerCase();
      const score = this.fuzzyScore(q, name);
      if (score > 0.1) {
        results.push({ item, score });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  /** Check if library is populated */
  isReady(): boolean {
    return this.rootPath !== null && this.items.size > 0;
  }

  // ─── Private ─────────────────────────────────────────────

  private indexItem(item: MediaItem): void {
    this.items.set(item.id, item);

    // Children index
    const key = item.parentId;
    const siblings = this.childrenIndex.get(key) ?? [];
    siblings.push(item.id);
    this.childrenIndex.set(key, siblings);

    // Name index (lowercase)
    const lowerName = item.name.toLowerCase();
    const nameEntries = this.nameIndex.get(lowerName) ?? [];
    nameEntries.push(item.id);
    this.nameIndex.set(lowerName, nameEntries);
  }

  private removeFromIndexes(item: MediaItem): void {
    // Remove from children index
    const parentKey = item.parentId;
    const siblings = this.childrenIndex.get(parentKey) ?? [];
    this.childrenIndex.set(
      parentKey,
      siblings.filter((id) => id !== item.id),
    );

    // Remove from name index
    const lowerName = item.name.toLowerCase();
    const nameEntries = this.nameIndex.get(lowerName) ?? [];
    const filtered = nameEntries.filter((id) => id !== item.id);
    if (filtered.length > 0) {
      this.nameIndex.set(lowerName, filtered);
    } else {
      this.nameIndex.delete(lowerName);
    }
  }

  /** Simple fuzzy scoring: checks if query chars appear in order */
  private fuzzyScore(query: string, target: string): number {
    let qi = 0;
    let score = 0;
    let consecutive = 0;

    for (let ti = 0; ti < target.length && qi < query.length; ti++) {
      if (target[ti] === query[qi]) {
        qi++;
        consecutive++;
        score += consecutive * 0.1 + 0.1;
      } else {
        consecutive = 0;
      }
    }

    if (qi < query.length) return 0; // Not all chars matched

    // Bonus for exact match
    if (target === query) score += 0.5;
    // Bonus for starts-with
    if (target.startsWith(query)) score += 0.3;

    return Math.min(1, score);
  }
}

/** Singleton library store */
export const libraryStore = new LibraryStore();
