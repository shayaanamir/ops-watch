import { TEAM_ROLES, type TeamDto, type TeamRole } from '@opswatch/shared';
import { useNavigate } from 'react-router';
import { TeamRoleBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Select } from '../../components/Field';
import { formatDateTime } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';
import { AddMemberForm } from './AddMemberForm';
import { useRemoveMember, useUpdateMemberRole } from './api';
import { canInTeam } from './permissions';

const ROLE_OPTIONS = TEAM_ROLES.map((r) => ({ value: r, label: r }));

export function MembersSection({ team }: { team: TeamDto }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canInTeam(team, user, 'owner');
  const updateRole = useUpdateMemberRole(team.id);
  const removeMember = useRemoveMember(team.id);

  function remove(userId: string, name: string) {
    const leaving = userId === user?.id;
    const question = leaving ? `Leave ${team.name}?` : `Remove ${name} from ${team.name}?`;
    if (!window.confirm(question)) return;
    removeMember.mutate(userId, {
      onSuccess: (updated) => {
        // Someone who just left (and isn't an admin) may no longer belong here.
        if (leaving && !canInTeam(updated, user, 'viewer')) navigate('/teams');
      },
    });
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Members ({team.members.length})</h2>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Member</th>
              <th className="px-4 py-2 font-medium">Role</th>
              <th className="px-4 py-2 font-medium">Added</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {team.members.map((m) => {
              const isSelf = m.user.id === user?.id;
              return (
                <tr key={m.user.id}>
                  <td className="px-4 py-2">
                    <div className="font-medium">
                      {m.user.name} {isSelf && <span className="text-slate-400">(you)</span>}
                    </div>
                    <div className="text-xs text-slate-500">{m.user.email}</div>
                  </td>
                  <td className="px-4 py-2">
                    {canManage ? (
                      <Select
                        aria-label={`Role for ${m.user.name}`}
                        options={ROLE_OPTIONS}
                        value={m.role}
                        disabled={updateRole.isPending}
                        onChange={(e) =>
                          updateRole.mutate({ userId: m.user.id, role: e.target.value as TeamRole })
                        }
                      />
                    ) : (
                      <TeamRoleBadge role={m.role} />
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-500">{formatDateTime(m.addedAt)}</td>
                  <td className="px-4 py-2 text-right">
                    {(canManage || isSelf) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => remove(m.user.id, m.user.name)}
                      >
                        {isSelf ? 'Leave' : 'Remove'}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canManage && <AddMemberForm team={team} />}
    </section>
  );
}
