import type {
  CreateOnCallScheduleBody,
  ItemResponse,
  OnCallNowDto,
  OnCallScheduleDto,
  UpdateOnCallScheduleBody,
} from '@opswatch/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';

export function useSchedules() {
  return useQuery({
    queryKey: queryKeys.schedules(),
    queryFn: async () =>
      (await api.get<ItemResponse<OnCallScheduleDto[]>>('/oncall/schedules')).data.data,
  });
}

/** Who is on call for a team now. Refreshed every minute, since shifts change on their own. */
export function useOnCallNow(teamId: string) {
  return useQuery({
    queryKey: queryKeys.onCallNow(teamId),
    queryFn: async () =>
      (await api.get<ItemResponse<OnCallNowDto>>('/oncall/current', { params: { team: teamId } }))
        .data.data,
    refetchInterval: 60_000,
  });
}

function useInvalidateOnCall() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['oncall'] });
}

export function useCreateSchedule() {
  const invalidate = useInvalidateOnCall();
  return useMutation({
    mutationFn: async (input: CreateOnCallScheduleBody) =>
      (await api.post<ItemResponse<OnCallScheduleDto>>('/oncall/schedules', input)).data.data,
    meta: { silent: true },
    onSuccess: invalidate,
  });
}

export function useUpdateSchedule(id: string) {
  const invalidate = useInvalidateOnCall();
  return useMutation({
    mutationFn: async (input: UpdateOnCallScheduleBody) =>
      (await api.patch<ItemResponse<OnCallScheduleDto>>(`/oncall/schedules/${id}`, input)).data
        .data,
    meta: { silent: true },
    onSuccess: invalidate,
  });
}

export function useDeleteSchedule() {
  const invalidate = useInvalidateOnCall();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/oncall/schedules/${id}`);
    },
    onSuccess: invalidate,
  });
}
