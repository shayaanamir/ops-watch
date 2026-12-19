import { SERVICE_STATUSES, type ServiceStatus } from '@opswatch/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { SearchInput, Select } from '../../components/Field';
import { Pagination } from '../../components/Pagination';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useAuth } from '../auth/AuthContext';
import { useTeams } from '../teams/api';
import { canInTeam } from '../teams/permissions';
import { useServices } from './api';
import { ServiceFormModal } from './ServiceFormModal';
import { ServicesTable } from './ServicesTable';

export function ServicesPage() {
  const { user } = useAuth();
  const isAdmin = user?.globalRole === 'admin';
  const [search, setSearch] = useState('');
  const [team, setTeam] = useState('');
  const [status, setStatus] = useState<ServiceStatus | ''>('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebouncedValue(search.trim()) || undefined;

  const services = useServices({
    q,
    team: team || undefined,
    status: status || undefined,
    page,
    limit: 20,
  });
  // All teams for the filter; my teams (with my role) for permissions.
  const allTeams = useTeams({ limit: 100 });
  const myTeams = useTeams({ mine: true, limit: 100 });

  const ownedTeams = (myTeams.data?.data ?? []).filter((t) => canInTeam(t, user, 'owner'));
  const creatableTeams = isAdmin ? (allTeams.data?.data ?? []) : ownedTeams;

  const resetPage = () => setPage(1);

  return (
    <section>
      <PageHeader
        title="Services"
        description="Everything OpsWatch watches, and who owns it."
        actions={
          creatableTeams.length > 0 && <Button onClick={() => setCreating(true)}>New service</Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <SearchInput
          aria-label="Search services"
          placeholder="Search services…"
          value={search}
          className="max-w-xs"
          onChange={(e) => {
            setSearch(e.target.value);
            resetPage();
          }}
        />
        <Select
          aria-label="Filter by team"
          value={team}
          onChange={(e) => {
            setTeam(e.target.value);
            resetPage();
          }}
          options={[
            { value: '', label: 'All teams' },
            ...(allTeams.data?.data ?? []).map((t) => ({ value: t.id, label: t.name })),
          ]}
        />
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ServiceStatus | '');
            resetPage();
          }}
          options={[
            { value: '', label: 'Any status' },
            ...SERVICE_STATUSES.map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) })),
          ]}
        />
      </div>

      {services.isPending ? (
        <Spinner />
      ) : services.isError ? (
        <QueryError error={services.error} onRetry={() => void services.refetch()} />
      ) : services.data.data.length === 0 ? (
        <EmptyState title={q || team || status ? 'No matching services' : 'No services yet'}>
          {ownedTeams.length === 0 &&
            !isAdmin &&
            'Services are added by team owners. Create or join a team to add one.'}
        </EmptyState>
      ) : (
        <>
          <ServicesTable services={services.data.data} teams={myTeams.data?.data ?? []} />
          <Pagination meta={services.data.meta} onPageChange={setPage} />
        </>
      )}

      <ServiceFormModal
        open={creating}
        onClose={() => setCreating(false)}
        teamOptions={creatableTeams}
      />
    </section>
  );
}
