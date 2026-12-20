import type { OnCallScheduleDto, TeamDto } from '@opswatch/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { formatDateTime } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';
import { useTeams } from '../teams/api';
import { canInTeam } from '../teams/permissions';
import { useDeleteSchedule, useOnCallNow, useSchedules } from './api';
import { ScheduleFormModal } from './ScheduleFormModal';

function OnCallNow({ teamId }: { teamId: string }) {
  const now = useOnCallNow(teamId);
  if (now.isPending) return <p className="text-sm text-slate-500">Checking…</p>;
  if (now.isError || !now.data.user) {
    return <p className="font-medium text-rose-700">Nobody is on call right now</p>;
  }
  return (
    <p>
      <span className="font-medium">{now.data.user.name}</span>{' '}
      {now.data.override && <Badge tone="amber">Override</Badge>}
      <span className="block text-xs text-slate-500">until {formatDateTime(now.data.until)}</span>
    </p>
  );
}

function ScheduleCard({ schedule, team }: { schedule: OnCallScheduleDto; team?: TeamDto }) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const remove = useDeleteSchedule();
  const canManage = user?.globalRole === 'admin' || (team ? canInTeam(team, user, 'owner') : false);
  const upcoming = schedule.overrides.filter((o) => new Date(o.to) > new Date());

  return (
    <article
      aria-label={schedule.team.name}
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <header className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">
            <Link to={`/teams/${schedule.team.id}`} className="hover:underline">
              {schedule.team.name}
            </Link>
          </h2>
          <p className="text-xs text-slate-500">
            {schedule.name} · {schedule.timezone}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-1">
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={!team}>
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              loading={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete ${schedule.team.name}'s on-call schedule? Nobody will be paged for its incidents.`)) {
                  remove.mutate(schedule.id);
                }
              }}
            >
              Delete
            </Button>
          </div>
        )}
      </header>

      <div className="text-sm">
        <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">On call now</h3>
        <OnCallNow teamId={schedule.team.id} />
      </div>

      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Rotation · {schedule.rotation.shiftLengthHours}h shifts
          </h3>
          <ol className="mt-1 list-decimal pl-5">
            {schedule.rotation.users.map((u) => (
              <li key={u.id}>{u.name}</li>
            ))}
          </ol>
        </div>
        <div>
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            If nobody acknowledges
          </h3>
          {schedule.escalationPolicy.length === 0 ? (
            <p className="mt-1 text-slate-500">No escalation: only the person on call is paged.</p>
          ) : (
            <ol className="mt-1 list-decimal pl-5">
              {schedule.escalationPolicy.map((s, i) => (
                <li key={i}>
                  after {s.delayMinutes} min, page{' '}
                  {s.targetType === 'user' ? s.targetUser?.name : 'whoever is on call'}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {upcoming.length > 0 && (
        <div className="text-sm">
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">Overrides</h3>
          <ul className="mt-1 space-y-0.5">
            {upcoming.map((o, i) => (
              <li key={i}>
                {o.user.name}: {formatDateTime(o.from)} – {formatDateTime(o.to)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {team && (
        <ScheduleFormModal
          open={editing}
          onClose={() => setEditing(false)}
          schedule={schedule}
          teams={[team]}
        />
      )}
    </article>
  );
}

/** Every team's on-call schedule, who is on call now, and what happens if they don't answer. */
export function OnCallPage() {
  const { user } = useAuth();
  const isAdmin = user?.globalRole === 'admin';
  const schedules = useSchedules();
  const allTeams = useTeams({ limit: 100 });
  const [creating, setCreating] = useState(false);

  const teamById = new Map((allTeams.data?.data ?? []).map((t) => [t.id, t]));
  const scheduled = new Set((schedules.data ?? []).map((s) => s.team.id));
  // One schedule per team: offer teams I own that don't have one yet.
  const creatable = (allTeams.data?.data ?? []).filter(
    (t) => !scheduled.has(t.id) && (isAdmin || canInTeam(t, user, 'owner')),
  );

  return (
    <section>
      <PageHeader
        title="On-call"
        description="Who gets paged when an incident opens, and who's next if they don't answer."
        actions={
          schedules.isSuccess &&
          creatable.length > 0 && <Button onClick={() => setCreating(true)}>New schedule</Button>
        }
      />
      {schedules.isPending ? (
        <Spinner />
      ) : schedules.isError ? (
        <QueryError error={schedules.error} onRetry={() => void schedules.refetch()} />
      ) : schedules.data.length === 0 ? (
        <EmptyState title="No on-call schedules yet">
          Until a team has one, its incidents page nobody. Team owners can add one.
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {schedules.data.map((s) => (
            <ScheduleCard key={s.id} schedule={s} team={teamById.get(s.team.id)} />
          ))}
        </div>
      )}
      <ScheduleFormModal open={creating} onClose={() => setCreating(false)} teams={creatable} />
    </section>
  );
}
