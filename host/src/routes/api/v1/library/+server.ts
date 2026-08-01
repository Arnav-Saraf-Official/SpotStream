import { json } from '@sveltejs/kit';
import { libraryStore } from '$server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const library = libraryStore.getLibrary();

  return json({
    success: true,
    data: library,
    timestamp: new Date().toISOString(),
  });
};
