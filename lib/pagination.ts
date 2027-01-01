/** Prisma 8 rejects fractional and unsafe row counts, and `page` and `limit` come from the query string. */
export function toRowWindow(page: number, limit: number): { offset: number; limit: number } {
  return {
    offset: Math.min(Math.trunc((page - 1) * limit), Number.MAX_SAFE_INTEGER),
    limit: Math.trunc(limit),
  };
}
