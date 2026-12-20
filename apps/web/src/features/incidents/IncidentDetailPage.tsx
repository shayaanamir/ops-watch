import { nextStatuses, type IncidentDto, type IncidentStatus } from '@opswatch/shared';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { IncidentStatusBadge, SeverityBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { QueryError, Spinner } from '../../components/Feedback';
import { formatDateTime, statusLabel } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';
import { LiveIndicator } from '../realtime/LiveIndicator';
import { useIncidentRoom } from '../realtime/RealtimeContext';
import { useTeam } from '../teams/api';
import { canInTeam } from '../teams/permissions';
import { toast } from 'sonner';
import { AlertsPanel } from './AlertsPanel';
import { useChangeStatus, useEscalate, useIncident } from './api';
import { EditIncidentModal } from './EditIncidentModal';
import { PostmortemPanel } from './PostmortemPanel';
import { Timeline } from './Timeline';

const ACTION_LABEL: Partial<Record<IncidentStatus, string>> = {
  acknowledged: 'Acknowledge',
  resolved: 'Resolve',
};

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-800">{children}</dd>
    </div>
  );
}

function StatusActions({ incident }: { incident: IncidentDto }) {
  const changeStatus = useChangeStatus(incident.id);
  const options = nextStatuses(incident.status);
  if (options.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Change status">
      {options.map((status) => (
        <Button
          key={status}
          size="sm"
          variant={status === 'resolved' || status === 'acknowledged' ? 'primary' : 'secondary'}
          loading={changeStatus.isPending && changeStatus.variables?.status === status}
          disabled={changeStatus.isPending}
          onClick={() => changeStatus.mutate({ status })}
        >
          {ACTION_LABEL[status] ?? `Mark ${statusLabel(status).toLowerCase()}`}
        </Button>
      ))}
    </div>
  );
}

/** Pages the next person in the team's escalation policy now, instead of waiting. */
function EscalateButton({ incidentId }: { incidentId: string }) {
  const escalate = useEscalate(incidentId);
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={escalate.isPending}
      onClick={() => {
        if (window.confirm('Page the next person in the escalation policy now?')) {
          escalate.mutate(undefined, { onSuccess: () => toast.success('Escalated') });
        }
      }}
    >
      Escalate
    </Button>
  );
}

function IncidentView({ incident }: { incident: IncidentDto }) {
  const { user } = useAuth();
  const team = useTeam(incident.team.id);
  const [editing, setEditing] = useState(false);
  useIncidentRoom(incident.id);

  // Mirrors the API: the team's responders (and admins) manage the incident.
  const canManage = team.data ? canInTeam(team.data, user, 'responder') : false;
  const open = incident.status !== 'resolved';

  return (
    <article className="space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-slate-500">
          <Link to="/" className="hover:underline">
            Incidents
          </Link>{' '}
          / <span className="font-mono">{incident.ref}</span>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">{incident.title}</h1>
            <div className="flex items-center gap-2">
              <SeverityBadge severity={incident.severity} />
              <IncidentStatusBadge status={incident.status} />
              <LiveIndicator />
            </div>
          </div>
          {canManage && open && (
            <div className="flex flex-col items-end gap-2">
              <StatusActions incident={incident} />
              <div className="flex gap-1">
                <EscalateButton incidentId={incident.id} />
                <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                  Edit details
                </Button>
              </div>
            </div>
          )}
        </div>
        {!canManage && team.isSuccess && open && (
          <p className="text-sm text-slate-500">
            Only responders of {incident.team.name} can update this incident.
          </p>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {incident.description && (
            <p className="text-sm whitespace-pre-wrap text-slate-700">{incident.description}</p>
          )}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <Timeline incidentId={incident.id} canWrite={canManage} />
          </div>
          <AlertsPanel incidentId={incident.id} />
          <PostmortemPanel incident={incident} canWrite={canManage} />
        </div>

        <dl className="space-y-4 self-start rounded-lg border border-slate-200 bg-white p-5">
          <Detail label="Team">
            <Link to={`/teams/${incident.team.id}`} className="hover:underline">
              {incident.team.name}
            </Link>
          </Detail>
          <Detail label="Commander">{incident.commander?.name ?? 'Nobody yet'}</Detail>
          <Detail label="Assignees">
            {incident.assignees.length ? incident.assignees.map((a) => a.name).join(', ') : '—'}
          </Detail>
          <Detail label="Affected services">
            {incident.services.length ? incident.services.map((s) => s.name).join(', ') : '—'}
          </Detail>
          <Detail label="Declared by">
            {incident.createdBy?.name ?? (incident.source === 'alert' ? 'An alert' : '—')}
          </Detail>
          <Detail label="Escalation">
            {incident.escalationLevel === 0 ? 'Not escalated' : `Level ${incident.escalationLevel}`}
          </Detail>
          <Detail label="Triggered">{formatDateTime(incident.triggeredAt)}</Detail>
          <Detail label="Acknowledged">{formatDateTime(incident.acknowledgedAt)}</Detail>
          <Detail label="Resolved">{formatDateTime(incident.resolvedAt)}</Detail>
        </dl>
      </div>

      {team.data && (
        <EditIncidentModal
          open={editing}
          onClose={() => setEditing(false)}
          incident={incident}
          team={team.data}
        />
      )}
    </article>
  );
}

export function IncidentDetailPage() {
  const { id = '' } = useParams();
  const incident = useIncident(id);

  if (incident.isPending) return <Spinner />;
  if (incident.isError) {
    return <QueryError error={incident.error} onRetry={() => void incident.refetch()} />;
  }
  return <IncidentView incident={incident.data} />;
}
