import type { IncidentDto, TeamDto, TimelineEventDto } from '@opswatch/shared';

export function makeIncident(overrides: Partial<IncidentDto> = {}): IncidentDto {
  return {
    id: 'i1',
    number: 7,
    ref: 'INC-7',
    title: 'Checkout errors',
    description: 'Lots of 500s',
    severity: 'SEV2',
    status: 'triggered',
    source: 'manual',
    team: { id: 't1', name: 'Platform', slug: 'platform' },
    services: [{ id: 's1', name: 'api-gateway', status: 'degraded' }],
    commander: null,
    assignees: [],
    createdBy: { id: 'u-other', name: 'Dana Declarer', email: 'dana@example.com' },
    escalationLevel: 0,
    triggeredAt: '2026-12-19T10:00:00.000Z',
    acknowledgedAt: null,
    resolvedAt: null,
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

export function makeTimelineEvent(overrides: Partial<TimelineEventDto> = {}): TimelineEventDto {
  return {
    id: 'e1',
    incident: 'i1',
    type: 'created',
    actor: { id: 'u-other', name: 'Dana Declarer', email: 'dana@example.com' },
    message: 'Declared SEV2: Checkout errors',
    payload: {},
    createdAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

/** Team t1 with the given members, each `[userId, role]`. */
export function makeTeam(members: [string, 'owner' | 'responder' | 'viewer'][]): TeamDto {
  return {
    id: 't1',
    name: 'Platform',
    slug: 'platform',
    description: null,
    members: members.map(([id, role]) => ({
      user: { id, name: `Name of ${id}`, email: `${id}@example.com` },
      role,
      addedAt: '2026-01-01T00:00:00.000Z',
    })),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

export const page = <T,>(data: T[], limit = 20) => ({
  data,
  meta: { page: 1, limit, total: data.length },
});
