import type {
  AlertDto,
  CreateIncidentInput,
  IncidentDto,
  IncidentStatus,
  IncidentSummaryDto,
  ItemResponse,
  Paginated,
  PostmortemDto,
  Severity,
  TimelineEventDto,
  UpdateIncidentInput,
  UpdatePostmortemBody,
} from '@opswatch/shared';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '../../lib/api';
import { toApiError } from '../../lib/apiError';
import { queryKeys } from '../../lib/queryKeys';

export interface IncidentsParams {
  status?: IncidentStatus[];
  severity?: Severity[];
  team?: string;
  q?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export function useIncidents(params: IncidentsParams) {
  return useQuery({
    queryKey: queryKeys.incidents(params),
    queryFn: async () => {
      const { status, severity, ...rest } = params;
      const res = await api.get<Paginated<IncidentDto>>('/incidents', {
        params: {
          ...rest,
          // The API takes comma-separated lists.
          status: status?.length ? status.join(',') : undefined,
          severity: severity?.length ? severity.join(',') : undefined,
        },
      });
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
}

export function useIncidentSummary(params: { team?: string } = {}) {
  return useQuery({
    queryKey: queryKeys.incidentSummary(params),
    queryFn: async () =>
      (await api.get<ItemResponse<IncidentSummaryDto>>('/incidents/summary', { params })).data.data,
  });
}

export function useIncident(id: string) {
  return useQuery({
    queryKey: queryKeys.incident(id),
    queryFn: async () => (await api.get<ItemResponse<IncidentDto>>(`/incidents/${id}`)).data.data,
  });
}

/** Up to the first 200 entries, oldest first. Live entries are appended by the socket. */
export function useTimeline(id: string) {
  return useQuery({
    queryKey: queryKeys.timeline(id),
    queryFn: async () =>
      (
        await api.get<Paginated<TimelineEventDto>>(`/incidents/${id}/timeline`, {
          params: { limit: 200 },
        })
      ).data,
  });
}

/** `null` while no postmortem has been written. */
export function usePostmortem(id: string) {
  return useQuery({
    queryKey: queryKeys.postmortem(id),
    queryFn: async () => {
      try {
        return (await api.get<ItemResponse<PostmortemDto>>(`/incidents/${id}/postmortem`)).data.data;
      } catch (err) {
        if (toApiError(err).status === 404) return null;
        throw err;
      }
    },
  });
}

/**
 * Stores a fresh incident everywhere it appears: its own page now, the lists and counts on
 * their next read. Used by mutations and by live updates alike.
 */
export function storeIncident(queryClient: QueryClient, incident: IncidentDto): void {
  queryClient.setQueryData(queryKeys.incident(incident.id), incident);
  void queryClient.invalidateQueries({ queryKey: ['incidents', 'list'] });
  void queryClient.invalidateQueries({ queryKey: ['incidents', 'summary'] });
}

/** Appends a timeline entry unless it's already there (a mutation and the socket may both deliver it). */
export function storeTimelineEvent(queryClient: QueryClient, event: TimelineEventDto): void {
  queryClient.setQueryData<Paginated<TimelineEventDto>>(queryKeys.timeline(event.incident), (old) => {
    if (!old || old.data.some((e) => e.id === event.id)) return old;
    return { data: [...old.data, event], meta: { ...old.meta, total: old.meta.total + 1 } };
  });
}

function useIncidentMutation<V>(request: (vars: V) => Promise<IncidentDto>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    meta: { silent },
    onSuccess: (incident) => {
      storeIncident(queryClient, incident);
      // The change added timeline entries; fetch them unless the socket already did.
      void queryClient.invalidateQueries({ queryKey: queryKeys.timeline(incident.id) });
    },
  });
}

export function useDeclareIncident() {
  return useIncidentMutation(
    async (input: CreateIncidentInput) =>
      (await api.post<ItemResponse<IncidentDto>>('/incidents', input)).data.data,
    true,
  );
}

export function useUpdateIncident(id: string) {
  return useIncidentMutation(
    async (input: UpdateIncidentInput) =>
      (await api.patch<ItemResponse<IncidentDto>>(`/incidents/${id}`, input)).data.data,
    true,
  );
}

export function useChangeStatus(id: string) {
  return useIncidentMutation(
    async ({ status, note }: { status: IncidentStatus; note?: string }) =>
      (await api.patch<ItemResponse<IncidentDto>>(`/incidents/${id}/status`, { status, note })).data
        .data,
  );
}

export function useEscalate(id: string) {
  return useIncidentMutation(
    async () => (await api.post<ItemResponse<IncidentDto>>(`/incidents/${id}/escalate`)).data.data,
  );
}

export function useIncidentAlerts(id: string) {
  return useQuery({
    queryKey: queryKeys.incidentAlerts(id),
    queryFn: async () => (await api.get<ItemResponse<AlertDto[]>>(`/incidents/${id}/alerts`)).data.data,
  });
}

export function useAddNote(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (message: string) =>
      (await api.post<ItemResponse<TimelineEventDto>>(`/incidents/${id}/timeline`, { message })).data
        .data,
    meta: { silent: true },
    onSuccess: (event) => storeTimelineEvent(queryClient, event),
  });
}

export function useSavePostmortem(id: string, { exists }: { exists: boolean }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdatePostmortemBody) => {
      const url = `/incidents/${id}/postmortem`;
      // PUT creates it the first time; PATCH afterwards only changes what was sent.
      const res = exists
        ? await api.patch<ItemResponse<PostmortemDto>>(url, input)
        : await api.put<ItemResponse<PostmortemDto>>(url, input);
      return res.data.data;
    },
    meta: { silent: true },
    onSuccess: (postmortem) => {
      queryClient.setQueryData(queryKeys.postmortem(id), postmortem);
      void queryClient.invalidateQueries({ queryKey: queryKeys.timeline(id) });
    },
  });
}
