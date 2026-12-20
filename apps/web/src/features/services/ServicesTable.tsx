import { SERVICE_STATUSES, type ServiceDto, type ServiceStatus, type TeamDto } from '@opswatch/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { ServiceStatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Select } from '../../components/Field';
import { safeHttpUrl } from '../../lib/safeUrl';
import { useAuth } from '../auth/AuthContext';
import { canInTeam } from '../teams/permissions';
import { useDeleteService, useUpdateService } from './api';
import { ServiceFormModal } from './ServiceFormModal';

const STATUS_OPTIONS = SERVICE_STATUSES.map((s) => ({
  value: s,
  label: s[0]!.toUpperCase() + s.slice(1),
}));

interface ServicesTableProps {
  services: ServiceDto[];
  /** Teams (with members) used to decide what the current user may change. */
  teams: TeamDto[];
  hideTeamColumn?: boolean;
}

export function ServicesTable({ services, teams, hideTeamColumn = false }: ServicesTableProps) {
  const { user } = useAuth();
  const updateService = useUpdateService();
  const deleteService = useDeleteService();
  const [editing, setEditing] = useState<ServiceDto | null>(null);

  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const can = (service: ServiceDto, role: 'responder' | 'owner') => {
    if (user?.globalRole === 'admin') return true;
    const team = teamsById.get(service.team.id);
    return team ? canInTeam(team, user, role) : false;
  };

  function onDelete(service: ServiceDto) {
    if (!window.confirm(`Delete ${service.name}? This cannot be undone.`)) return;
    deleteService.mutate(service.id);
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="px-4 py-2 font-medium">Service</th>
            {!hideTeamColumn && <th className="px-4 py-2 font-medium">Team</th>}
            <th className="px-4 py-2 font-medium">Tier</th>
            <th className="px-4 py-2 font-medium">Status</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {services.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-2">
                <div className="font-medium">{s.name}</div>
                {s.description && <div className="text-xs text-slate-500">{s.description}</div>}
                {safeHttpUrl(s.runbookUrl) && (
                  <a
                    href={safeHttpUrl(s.runbookUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Runbook
                  </a>
                )}
              </td>
              {!hideTeamColumn && (
                <td className="px-4 py-2">
                  <Link to={`/teams/${s.team.id}`} className="hover:underline">
                    {s.team.name}
                  </Link>
                </td>
              )}
              <td className="px-4 py-2 text-slate-600">{s.tier.replace('tier', 'Tier ')}</td>
              <td className="px-4 py-2">
                {can(s, 'responder') ? (
                  <Select
                    aria-label={`Status of ${s.name}`}
                    options={STATUS_OPTIONS}
                    value={s.status}
                    disabled={updateService.isPending}
                    onChange={(e) =>
                      updateService.mutate({
                        id: s.id,
                        input: { status: e.target.value as ServiceStatus },
                      })
                    }
                  />
                ) : (
                  <ServiceStatusBadge status={s.status} />
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-right">
                {can(s, 'owner') && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => onDelete(s)}>
                      Delete
                    </Button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ServiceFormModal
        open={editing !== null}
        onClose={() => setEditing(null)}
        service={editing ?? undefined}
      />
    </div>
  );
}
