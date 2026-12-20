/**
 * Every query key in one place. Keys share a first segment per resource, so invalidating
 * `['teams']` refreshes every team list and every single team.
 */
export const queryKeys = {
  users: (params: object) => ['users', 'list', params] as const,
  teams: (params: object) => ['teams', 'list', params] as const,
  team: (id: string) => ['teams', 'detail', id] as const,
  services: (params: object) => ['services', 'list', params] as const,
  incidents: (params: object) => ['incidents', 'list', params] as const,
  incidentSummary: (params: object) => ['incidents', 'summary', params] as const,
  incident: (id: string) => ['incidents', 'detail', id] as const,
  timeline: (id: string) => ['incidents', 'timeline', id] as const,
  postmortem: (id: string) => ['incidents', 'postmortem', id] as const,
  incidentAlerts: (id: string) => ['incidents', 'alerts', id] as const,
  auditLogs: (params: object) => ['audit-logs', params] as const,
  schedules: () => ['oncall', 'schedules'] as const,
  onCallNow: (teamId: string) => ['oncall', 'current', teamId] as const,
};
