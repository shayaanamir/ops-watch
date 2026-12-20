import {
  AUDITED_ENTITIES,
  type AuditedEntity,
  type AuditLogDto,
  type Paginated,
} from '@opswatch/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { Select } from '../../components/Field';
import { Pagination } from '../../components/Pagination';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { queryKeys } from '../../lib/queryKeys';

function useAuditLogs(params: { entity?: AuditedEntity; page: number; limit: number }) {
  return useQuery({
    queryKey: queryKeys.auditLogs(params),
    queryFn: async () => (await api.get<Paginated<AuditLogDto>>('/audit-logs', { params })).data,
    placeholderData: keepPreviousData,
  });
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function Changes({ diff }: { diff: AuditLogDto['diff'] }) {
  if (!diff) return <span className="text-slate-400">—</span>;
  return (
    <ul className="space-y-0.5">
      {Object.entries(diff).map(([field, { from, to }]) => (
        <li key={field}>
          <span className="font-medium">{field}</span>: {show(from)} → {show(to)}
        </li>
      ))}
    </ul>
  );
}

/** Admins only: who changed which users, teams and services. */
export function AuditLogPage() {
  const [entity, setEntity] = useState<AuditedEntity | ''>('');
  const [page, setPage] = useState(1);
  const logs = useAuditLogs({ entity: entity || undefined, page, limit: 50 });

  return (
    <section>
      <PageHeader title="Audit log" description="Every change to users, teams and services." />
      <div className="mb-4">
        <Select
          aria-label="Filter by type"
          value={entity}
          options={[
            { value: '', label: 'Everything' },
            ...AUDITED_ENTITIES.map((e) => ({ value: e, label: `${e}s` })),
          ]}
          onChange={(e) => {
            setEntity(e.target.value as AuditedEntity | '');
            setPage(1);
          }}
        />
      </div>

      {logs.isPending ? (
        <Spinner />
      ) : logs.isError ? (
        <QueryError error={logs.error} onRetry={() => void logs.refetch()} />
      ) : logs.data.data.length === 0 ? (
        <EmptyState title="Nothing recorded yet" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2">When</th>
                  <th className="px-4 py-2">Who</th>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Changes</th>
                  <th className="px-4 py-2">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {logs.data.data.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-600">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-2">{log.actor?.name ?? 'System'}</td>
                    <td className="px-4 py-2 font-mono text-xs">{log.action}</td>
                    <td className="px-4 py-2 text-xs text-slate-700">
                      <Changes diff={log.diff} />
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500">{log.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={logs.data.meta} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}
