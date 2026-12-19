import { TEAM_ROLES, type AuthUser, type TeamDto, type TeamRole } from '@opswatch/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { SearchInput, Select } from '../../components/Field';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useUsers } from '../users/api';
import { useAddMember } from './api';

const ROLE_OPTIONS = TEAM_ROLES.map((r) => ({ value: r, label: r }));

/** Search for a user by name or email, pick a role, add them to the team. */
export function AddMemberForm({ team }: { team: TeamDto }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<TeamRole>('responder');
  const q = useDebouncedValue(search.trim());
  const addMember = useAddMember(team.id);

  const memberIds = new Set(team.members.map((m) => m.user.id));
  const users = useUsers({ q, limit: 8 }, { enabled: q.length > 0 && !selected });
  const candidates = (users.data?.data ?? []).filter((u) => !memberIds.has(u.id));

  function add() {
    if (!selected) return;
    addMember.mutate(
      { user: selected.id, role },
      {
        onSuccess: () => {
          setSelected(null);
          setSearch('');
        },
      },
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h3 className="mb-3 text-sm font-semibold">Add a member</h3>
      <div className="flex flex-wrap items-start gap-2">
        <div className="relative min-w-60 flex-1">
          {selected ? (
            <div className="flex items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">
              <span>
                {selected.name} <span className="text-slate-500">({selected.email})</span>
              </span>
              <button
                type="button"
                className="text-xs text-slate-500 hover:text-slate-900"
                onClick={() => setSelected(null)}
              >
                Change
              </button>
            </div>
          ) : (
            <SearchInput
              aria-label="Search users to add"
              placeholder="Search by name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {!selected && q && (
            <ul
              aria-label="Matching users"
              className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg"
            >
              {users.isFetching && candidates.length === 0 ? (
                <li className="px-3 py-2 text-sm text-slate-500">Searching…</li>
              ) : candidates.length === 0 ? (
                <li className="px-3 py-2 text-sm text-slate-500">No users to add</li>
              ) : (
                candidates.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                      onClick={() => setSelected(u)}
                    >
                      {u.name} <span className="text-slate-500">{u.email}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        <Select
          aria-label="Role"
          options={ROLE_OPTIONS}
          value={role}
          onChange={(e) => setRole(e.target.value as TeamRole)}
        />
        <Button onClick={add} disabled={!selected} loading={addMember.isPending}>
          Add
        </Button>
      </div>
    </div>
  );
}
