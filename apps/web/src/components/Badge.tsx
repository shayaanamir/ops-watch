import type { IncidentStatus, ServiceStatus, Severity, TeamRole } from '@opswatch/shared';
import type { ReactNode } from 'react';
import { statusLabel } from '../lib/format';

type Tone = 'slate' | 'green' | 'amber' | 'red' | 'blue';

const TONES: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const SERVICE_STATUS: Record<ServiceStatus, { tone: Tone; label: string }> = {
  operational: { tone: 'green', label: 'Operational' },
  degraded: { tone: 'amber', label: 'Degraded' },
  outage: { tone: 'red', label: 'Outage' },
};

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  const { tone, label } = SERVICE_STATUS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

const SEVERITY_TONE: Record<Severity, Tone> = {
  SEV1: 'red',
  SEV2: 'amber',
  SEV3: 'blue',
  SEV4: 'slate',
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={SEVERITY_TONE[severity]}>{severity}</Badge>;
}

const INCIDENT_STATUS_TONE: Record<IncidentStatus, Tone> = {
  triggered: 'red',
  acknowledged: 'amber',
  investigating: 'amber',
  identified: 'blue',
  monitoring: 'blue',
  resolved: 'green',
};

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return <Badge tone={INCIDENT_STATUS_TONE[status]}>{statusLabel(status)}</Badge>;
}

const TEAM_ROLE_TONE: Record<TeamRole, Tone> = { owner: 'blue', responder: 'slate', viewer: 'slate' };

export function TeamRoleBadge({ role }: { role: TeamRole }) {
  return <Badge tone={TEAM_ROLE_TONE[role]}>{role}</Badge>;
}
