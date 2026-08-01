import { json } from '@sveltejs/kit';
import { getSystemStatus } from '$server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  return json({
    success: true,
    data: getSystemStatus(),
    timestamp: new Date().toISOString(),
  });
};
