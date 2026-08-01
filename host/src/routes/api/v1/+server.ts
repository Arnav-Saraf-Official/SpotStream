import { json } from '@sveltejs/kit';
import { libraryStore, getSystemStatus } from '$server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const library = libraryStore.getLibrary();
  const system = getSystemStatus();

  return json({
    success: true,
    data: {
      library,
      system,
    },
    timestamp: new Date().toISOString(),
  });
};
