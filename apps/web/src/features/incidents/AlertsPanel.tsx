import { Badge, SeverityBadge } from '../../components/Badge';
import { formatDateTime, timeAgo } from '../../lib/format';
import { useIncidentAlerts } from './api';

/** The monitoring alerts that raised or joined this incident. Hidden when there are none. */
export function AlertsPanel({ incidentId }: { incidentId: string }) {
  const alerts = useIncidentAlerts(incidentId);
  if (!alerts.data?.length) return null;

  return (
    <section
      aria-labelledby="alerts-heading"
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-5"
    >
      <h2 id="alerts-heading" className="font-semibold">
        Alerts
      </h2>
      <ul className="divide-y divide-slate-100 text-sm">
        {alerts.data.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
            <SeverityBadge severity={a.severity} />
            <Badge tone={a.status === 'firing' ? 'red' : 'green'}>
              {a.status === 'firing' ? 'Firing' : 'Resolved at source'}
            </Badge>
            <span className="font-medium">{a.title}</span>
            <span className="text-slate-500">
              {a.service} · {a.source} · {a.occurrences}×, last{' '}
              <time dateTime={a.lastSeenAt} title={formatDateTime(a.lastSeenAt)}>
                {timeAgo(a.lastSeenAt)}
              </time>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
