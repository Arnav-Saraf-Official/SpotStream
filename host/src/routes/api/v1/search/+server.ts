import { json } from '@sveltejs/kit';
import { libraryStore } from '$server';
import type { RequestHandler } from './$types';
import { SearchQuerySchema } from '@spotstream/shared';

export const GET: RequestHandler = async ({ url }) => {
  const rawQuery = url.searchParams.get('q') ?? '';
  const rawLimit = url.searchParams.get('limit') ?? '50';
  const rawTypes = url.searchParams.get('types');

  const parseResult = SearchQuerySchema.safeParse({
    q: rawQuery,
    limit: rawLimit,
    types: rawTypes ? rawTypes.split(',') : undefined,
  });

  if (!parseResult.success) {
    return json(
      {
        success: false,
        error: { code: 'INVALID_PARAMS', message: parseResult.error.message },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  }

  const { q, limit, types } = parseResult.data;
  const results = libraryStore.search(q, limit, types);

  return json({
    success: true,
    data: {
      query: q,
      results,
      total: results.length,
    },
    timestamp: new Date().toISOString(),
  });
};
