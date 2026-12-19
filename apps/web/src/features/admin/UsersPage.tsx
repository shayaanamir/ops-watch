import { GLOBAL_ROLES, type AuthUser, type GlobalRole } from '@opswatch/shared';
import { useState } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { SearchInput, Select } from '../../components/Field';
import { Pagination } from '../../components/Pagination';
import { formatDateTime } from '../../lib/format';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useAuth } from '../auth/AuthContext';
import { useUpdateUser, useUsers } from '../users/api';
import { CreateUserModal } from './CreateUserModal';

const ROLE_OPTIONS = GLOBAL_ROLES.map((r) => ({ value: r, label: r }));

export function UsersPage() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebouncedValue(search.trim()) || undefined;
  const users = useUsers({ q, page, limit: 20, includeInactive: true });
  const updateUser = useUpdateUser();

  function toggleActive(user: AuthUser) {
    const verb = user.isActive ? 'Deactivate' : 'Reactivate';
    const note = user.isActive ? ' They will be signed out everywhere.' : '';
    if (!window.confirm(`${verb} ${user.name}?${note}`)) return;
    updateUser.mutate({ id: user.id, input: { isActive: !user.isActive } });
  }

  return (
    <section>
      <PageHeader
        title="Users"
        description="Everyone with an OpsWatch account."
        actions={<Button onClick={() => setCreating(true)}>New user</Button>}
      />
      <SearchInput
        aria-label="Search users"
        placeholder="Search by name or email…"
        value={search}
        className="mb-4 max-w-xs"
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
      />

      {users.isPending ? (
        <Spinner />
      ) : users.isError ? (
        <QueryError error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.data.length === 0 ? (
        <EmptyState title="No matching users" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">User</th>
                  <th className="px-4 py-2 font-medium">Role</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Last login</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.data.data.map((u) => {
                  const isSelf = u.id === me?.id;
                  return (
                    <tr key={u.id} className={u.isActive ? '' : 'text-slate-400'}>
                      <td className="px-4 py-2">
                        <div className="font-medium">
                          {u.name} {isSelf && <span className="text-slate-400">(you)</span>}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-2">
                        <Select
                          aria-label={`Role for ${u.name}`}
                          options={ROLE_OPTIONS}
                          value={u.globalRole}
                          disabled={isSelf || updateUser.isPending}
                          title={isSelf ? "You can't change your own role" : undefined}
                          onChange={(e) =>
                            updateUser.mutate({
                              id: u.id,
                              input: { globalRole: e.target.value as GlobalRole },
                            })
                          }
                        />
                      </td>
                      <td className="px-4 py-2">
                        {u.isActive ? <Badge tone="green">Active</Badge> : <Badge>Deactivated</Badge>}
                      </td>
                      <td className="px-4 py-2 text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                      <td className="px-4 py-2 text-right">
                        {!isSelf && (
                          <Button variant="ghost" size="sm" onClick={() => toggleActive(u)}>
                            {u.isActive ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={users.data.meta} onPageChange={setPage} />
        </>
      )}

      <CreateUserModal open={creating} onClose={() => setCreating(false)} />
    </section>
  );
}
