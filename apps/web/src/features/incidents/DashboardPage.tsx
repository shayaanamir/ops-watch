import {
  INCIDENT_STATUSES,
  OPEN_INCIDENT_STATUSES,
  SEVERITIES,
  type IncidentDto,
  type IncidentStatus,
  type Severity,
} from '@opswatch/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { IncidentStatusBadge, SeverityBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { SearchInput, Select } from '../../components/Field';
import { Pagination } from '../../components/Pagination';
import { formatDateTime, statusLabel, timeAgo } from '../../lib/format';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { LiveIndicator } from '../realtime/LiveIndicator';
import { useTeams } from '../teams/api';
import { useIncidents, useIncidentSummary } from './api';
import { DeclareIncidentModal } from './DeclareIncidentModal';

type View = 'open' | 'resolved' | 'all' | IncidentStatus;

const VIEW_STATUSES: Record<View, IncidentStatus[] | undefined> = {
  open: [...OPEN_INCIDENT_STATUSES],
  resolved: ['resolved'],
  all: undefined,
  ...Object.fromEntries(INCIDENT_STATUSES.map((s) => [s, [s]])),
} as Record<View, IncidentStatus[] | undefined>;

const VIEW_OPTIONS = [
  { value: 'open', label: 'Open incidents' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All incidents' },
  ...OPEN_INCIDENT_STATUSES.map((s) => ({ value: s, label: `Only ${statusLabel(s).toLowerCase()}` })),
];

function SummaryTile({ label, value, tone }: { label: string; value?: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${value ? tone : 'text-slate-900'}`}>
        {value ?? '–'}
      </p>
    </div>
  );
}

function IncidentRow({ incident }: { incident: IncidentDto }) {
  return (
    <tr className="hover:bg-slate-50">
      <td className="px-4 py-3 font-mono text-xs text-slate-500">{incident.ref}</td>
      <td className="px-4 py-3">
        <Link to={`/incidents/${incident.id}`} className="font-medium text-slate-900 hover:underline">
          {incident.title}
        </Link>
        {incident.services.length > 0 && (
          <p className="text-xs text-slate-500">{incident.services.map((s) => s.name).join(', ')}</p>
        )}
      </td>
      <td className="px-4 py-3">
        <SeverityBadge severity={incident.severity} />
      </td>
      <td className="px-4 py-3">
        <IncidentStatusBadge status={incident.status} />
      </td>
      <td className="px-4 py-3 text-sm text-slate-700">{incident.team.name}</td>
      <td className="px-4 py-3 text-sm text-slate-700">{incident.commander?.name ?? '—'}</td>
      <td className="px-4 py-3 text-sm text-slate-500" title={formatDateTime(incident.triggeredAt)}>
        {timeAgo(incident.triggeredAt)}
      </td>
    </tr>
  );
}

export function DashboardPage() {
  const [view, setView] = useState<View>('open');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const [team, setTeam] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [declaring, setDeclaring] = useState(false);
  const q = useDebouncedValue(search.trim()) || undefined;

  const summary = useIncidentSummary();
  const teams = useTeams({ limit: 100 });
  const incidents = useIncidents({
    status: VIEW_STATUSES[view],
    severity: severity ? [severity] : undefined,
    team: team || undefined,
    q,
    // Open incidents: worst first. Otherwise: newest first.
    sort: view === 'open' ? 'severity' : '-createdAt',
    page,
    limit: 20,
  });

  const filtered = view !== 'open' || severity || team || q;
  const reset = () => setPage(1);

  return (
    <section>
      <PageHeader
        title="Incidents"
        description={<LiveIndicator />}
        actions={
          <Button variant="danger" onClick={() => setDeclaring(true)}>
            Declare incident
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryTile label="Open" value={summary.data?.open} tone="text-slate-900" />
        <SummaryTile label="SEV1" value={summary.data?.bySeverity.SEV1} tone="text-rose-600" />
        <SummaryTile label="SEV2" value={summary.data?.bySeverity.SEV2} tone="text-amber-600" />
        <SummaryTile
          label="Unacknowledged"
          value={summary.data?.byStatus.triggered}
          tone="text-rose-600"
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <SearchInput
          aria-label="Search incidents"
          placeholder="Search title or INC-42…"
          className="max-w-xs"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            reset();
          }}
        />
        <Select
          aria-label="Which incidents"
          value={view}
          options={VIEW_OPTIONS}
          onChange={(e) => {
            setView(e.target.value as View);
            reset();
          }}
        />
        <Select
          aria-label="Filter by severity"
          value={severity}
          options={[
            { value: '', label: 'Any severity' },
            ...SEVERITIES.map((s) => ({ value: s, label: s })),
          ]}
          onChange={(e) => {
            setSeverity(e.target.value as Severity | '');
            reset();
          }}
        />
        <Select
          aria-label="Filter by team"
          value={team}
          options={[
            { value: '', label: 'All teams' },
            ...(teams.data?.data ?? []).map((t) => ({ value: t.id, label: t.name })),
          ]}
          onChange={(e) => {
            setTeam(e.target.value);
            reset();
          }}
        />
      </div>

      {incidents.isPending ? (
        <Spinner />
      ) : incidents.isError ? (
        <QueryError error={incidents.error} onRetry={() => void incidents.refetch()} />
      ) : incidents.data.data.length === 0 ? (
        <EmptyState title={filtered ? 'No matching incidents' : 'No open incidents'}>
          {!filtered && 'All quiet. Declare one if something is wrong.'}
        </EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2">Ref</th>
                  <th className="px-4 py-2">Incident</th>
                  <th className="px-4 py-2">Severity</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Team</th>
                  <th className="px-4 py-2">Commander</th>
                  <th className="px-4 py-2">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidents.data.data.map((incident) => (
                  <IncidentRow key={incident.id} incident={incident} />
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={incidents.data.meta} onPageChange={setPage} />
        </>
      )}

      <DeclareIncidentModal open={declaring} onClose={() => setDeclaring(false)} />
    </section>
  );
}
