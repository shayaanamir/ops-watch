import type {
  AddTeamMemberInput,
  CreateTeamInput,
  ItemResponse,
  Paginated,
  TeamDto,
  TeamRole,
  UpdateTeamInput,
} from '@opswatch/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';

export interface TeamsParams {
  q?: string;
  mine?: boolean;
  page?: number;
  limit?: number;
}

export function useTeams(params: TeamsParams) {
  return useQuery({
    queryKey: queryKeys.teams(params),
    queryFn: async () => {
      const { mine, ...rest } = params;
      const res = await api.get<Paginated<TeamDto>>('/teams', {
        params: { ...rest, mine: mine ? 'true' : undefined },
      });
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
}

export function useTeam(id: string) {
  return useQuery({
    queryKey: queryKeys.team(id),
    queryFn: async () => (await api.get<ItemResponse<TeamDto>>(`/teams/${id}`)).data.data,
  });
}

/** After any change to one team: store the fresh copy and refresh the lists. */
function useTeamUpdated() {
  const queryClient = useQueryClient();
  return (team: TeamDto) => {
    queryClient.setQueryData(queryKeys.team(team.id), team);
    void queryClient.invalidateQueries({ queryKey: ['teams', 'list'] });
  };
}

export function useCreateTeam() {
  const onUpdated = useTeamUpdated();
  return useMutation({
    mutationFn: async (input: CreateTeamInput) =>
      (await api.post<ItemResponse<TeamDto>>('/teams', input)).data.data,
    meta: { silent: true },
    onSuccess: onUpdated,
  });
}

export function useUpdateTeam(id: string) {
  const onUpdated = useTeamUpdated();
  return useMutation({
    mutationFn: async (input: UpdateTeamInput) =>
      (await api.patch<ItemResponse<TeamDto>>(`/teams/${id}`, input)).data.data,
    meta: { silent: true },
    onSuccess: onUpdated,
  });
}

export function useDeleteTeam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/teams/${id}`);
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.team(id) });
      void queryClient.invalidateQueries({ queryKey: ['teams', 'list'] });
    },
  });
}

export function useAddMember(teamId: string) {
  const onUpdated = useTeamUpdated();
  return useMutation({
    mutationFn: async (input: AddTeamMemberInput) =>
      (await api.post<ItemResponse<TeamDto>>(`/teams/${teamId}/members`, input)).data.data,
    onSuccess: onUpdated,
  });
}

export function useUpdateMemberRole(teamId: string) {
  const onUpdated = useTeamUpdated();
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: TeamRole }) =>
      (await api.patch<ItemResponse<TeamDto>>(`/teams/${teamId}/members/${userId}`, { role })).data
        .data,
    onSuccess: onUpdated,
  });
}

export function useRemoveMember(teamId: string) {
  const onUpdated = useTeamUpdated();
  return useMutation({
    mutationFn: async (userId: string) =>
      (await api.delete<ItemResponse<TeamDto>>(`/teams/${teamId}/members/${userId}`)).data.data,
    onSuccess: onUpdated,
  });
}
