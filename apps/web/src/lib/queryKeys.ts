/**
 * Every query key in one place. Keys share a first segment per resource, so invalidating
 * `['teams']` refreshes every team list and every single team.
 */
export const queryKeys = {
  users: (params: object) => ['users', 'list', params] as const,
  teams: (params: object) => ['teams', 'list', params] as const,
  team: (id: string) => ['teams', 'detail', id] as const,
  services: (params: object) => ['services', 'list', params] as const,
};
