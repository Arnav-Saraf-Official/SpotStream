import { json } from '@sveltejs/kit';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, isAbsolute, normalize, sep } from 'node:path';
import { homedir } from 'node:os';
import type { RequestHandler } from './$types';

interface BrowseEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
}

/** Get available drives on Windows, or common root paths on other OS */
function getRoots(): BrowseEntry[] {
  if (process.platform === 'win32') {
    const drives: BrowseEntry[] = [];
    for (let code = 65; code <= 90; code++) {
      const letter = String.fromCharCode(code);
      const drivePath = `${letter}:\\`;
      try {
        if (existsSync(drivePath)) {
          drives.push({
            name: `(${letter}:)`,
            path: drivePath,
            isDirectory: true,
            size: 0,
          });
        }
      } catch { /* skip */ }
    }
    return drives;
  }

  // Unix/macOS: root and home
  const entries: BrowseEntry[] = [];
  try {
    entries.push({ name: '/', path: '/', isDirectory: true, size: 0 });
    entries.push({
      name: 'Home',
      path: homedir(),
      isDirectory: true,
      size: 0,
    });
  } catch { /* skip */ }
  return entries;
}

export const GET: RequestHandler = async ({ url }) => {
  const rawPath = url.searchParams.get('path');

  // If no path requested, return roots
  if (!rawPath) {
    return json({
      success: true,
      data: {
        path: null,
        entries: getRoots(),
      },
      timestamp: new Date().toISOString(),
    });
  }

  // Resolve and validate path
  const resolvedPath = isAbsolute(rawPath) ? normalize(rawPath) : resolve(rawPath);

  if (!existsSync(resolvedPath)) {
    return json(
      {
        success: false,
        error: { code: 'NOT_FOUND', message: `Path not found: ${resolvedPath}` },
        timestamp: new Date().toISOString(),
      },
      { status: 404 },
    );
  }

  let stat;
  try {
    stat = statSync(resolvedPath);
  } catch {
    return json(
      {
        success: false,
        error: { code: 'ACCESS_DENIED', message: `Cannot access: ${resolvedPath}` },
        timestamp: new Date().toISOString(),
      },
      { status: 403 },
    );
  }

  if (!stat.isDirectory()) {
    // Return parent directory instead
    const parentPath = resolvedPath.substring(0, resolvedPath.lastIndexOf(sep));
    return json({
      success: true,
      data: {
        path: parentPath,
        entries: listDirectory(parentPath),
        parent: getRootPath(resolvedPath),
      },
      timestamp: new Date().toISOString(),
    });
  }

  // Determine parent for breadcrumb
  const parent = resolvedPath === sep
    ? null
    : resolvedPath.substring(0, resolvedPath.lastIndexOf(sep)) || sep;

  return json({
    success: true,
    data: {
      path: resolvedPath,
      entries: listDirectory(resolvedPath),
      parent: parent !== resolvedPath ? parent : null,
    },
    timestamp: new Date().toISOString(),
  });
};

function listDirectory(dirPath: string): BrowseEntry[] {
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((e) => {
        if (e.name.startsWith('.')) return false;
        if (e.name.startsWith('$')) return false;
        return true;
      })
      .map((e) => {
        const fullPath = join(dirPath, e.name);
        let size = 0;
        try {
          if (!e.isDirectory()) {
            size = statSync(fullPath).size;
          }
        } catch { /* ignore */ }
        return {
          name: e.name,
          path: fullPath,
          isDirectory: e.isDirectory(),
          size,
        };
      })
      .sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });
  } catch {
    return [];
  }
}

function getRootPath(filePath: string): string | null {
  const parent = filePath.substring(0, filePath.lastIndexOf(sep)) || sep;
  return parent !== filePath ? parent : null;
}
