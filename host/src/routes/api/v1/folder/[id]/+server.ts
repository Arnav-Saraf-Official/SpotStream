import { json } from '@sveltejs/kit';
import { libraryStore } from '$server';
import type { RequestHandler } from './$types';
import type { BreadcrumbItem } from '@spotstream/shared';

export const GET: RequestHandler = async ({ params }) => {
  const { id } = params;
  const folder = libraryStore.getById(id);

  if (!folder) {
    return json(
      {
        success: false,
        error: { code: 'NOT_FOUND', message: `Folder ${id} not found` },
        timestamp: new Date().toISOString(),
      },
      { status: 404 },
    );
  }

  if (folder.type !== 'folder') {
    return json(
      {
        success: false,
        error: { code: 'NOT_A_FOLDER', message: `Item ${id} is not a folder` },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  }

  // Build breadcrumbs with depth guard
  const breadcrumbs: BreadcrumbItem[] = [];
  let current = folder;
  let depth = 0;
  const MAX_BREADCRUMB_DEPTH = 50;
  while (current.parentId && depth < MAX_BREADCRUMB_DEPTH) {
    const parent = libraryStore.getById(current.parentId);
    if (!parent) break;
    breadcrumbs.unshift({ id: parent.id, name: parent.name });
    current = parent;
    depth++;
  }

  // Use buildTree to get properly nested children
  const children = libraryStore.buildTree(id);

  return json({
    success: true,
    data: {
      folder: { ...folder, children },
      breadcrumbs,
    },
    timestamp: new Date().toISOString(),
  });
};
