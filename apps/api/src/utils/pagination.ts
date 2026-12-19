import type { PageMeta } from '@opswatch/shared';

export interface PageRequest {
  page: number;
  limit: number;
}

export function skipFor({ page, limit }: PageRequest): number {
  return (page - 1) * limit;
}

export function pageMeta({ page, limit }: PageRequest, total: number): PageMeta {
  return { page, limit, total };
}
