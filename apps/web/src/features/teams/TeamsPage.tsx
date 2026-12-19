import { useState } from 'react';
import { Link } from 'react-router';
import { TeamRoleBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { SearchInput } from '../../components/Field';
import { Pagination } from '../../components/Pagination';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useAuth } from '../auth/AuthContext';
import { useTeams } from './api';
import { teamRoleOf } from './permissions';
import { TeamFormModal } from './TeamFormModal';

export function TeamsPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebouncedValue(search.trim()) || undefined;
  const teams = useTeams({ q, mine, page, limit: 12 });

  return (
    <section>
      <PageHeader
        title="Teams"
        description="Teams own services and respond to their incidents."
        actions={<Button onClick={() => setCreating(true)}>New team</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <SearchInput
          aria-label="Search teams"
          placeholder="Search teams…"
          value={search}
          className="max-w-xs"
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => {
              setMine(e.target.checked);
              setPage(1);
            }}
          />
          Only my teams
        </label>
      </div>

      {teams.isPending ? (
        <Spinner />
      ) : teams.isError ? (
        <QueryError error={teams.error} onRetry={() => void teams.refetch()} />
      ) : teams.data.data.length === 0 ? (
        <EmptyState title={q || mine ? 'No matching teams' : 'No teams yet'}>
          Create a team to start adding services.
        </EmptyState>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {teams.data.data.map((team) => {
              const role = teamRoleOf(team, user?.id);
              return (
                <li key={team.id}>
                  <Link
                    to={`/teams/${team.id}`}
                    className="block h-full rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold">{team.name}</h2>
                      {role && <TeamRoleBadge role={role} />}
                    </div>
                    <p className="text-xs text-slate-500">{team.slug}</p>
                    {team.description && (
                      <p className="mt-2 line-clamp-2 text-sm text-slate-600">{team.description}</p>
                    )}
                    <p className="mt-3 text-xs text-slate-500">
                      {team.members.length} member{team.members.length === 1 ? '' : 's'}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination meta={teams.data.meta} onPageChange={setPage} />
        </>
      )}

      <TeamFormModal open={creating} onClose={() => setCreating(false)} />
    </section>
  );
}
