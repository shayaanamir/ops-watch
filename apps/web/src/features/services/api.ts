import type {
  CreateServiceInput,
  ItemResponse,
  Paginated,
  ServiceDto,
  ServiceStatus,
  UpdateServiceInput,
} from '@opswatch/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';

export interface ServicesParams {
  q?: string;
  team?: string;
  status?: ServiceStatus;
  page?: number;
  limit?: number;
}

export function useServices(params: ServicesParams) {
  return useQuery({
    queryKey: queryKeys.services(params),
    queryFn: async () => (await api.get<Paginated<ServiceDto>>('/services', { params })).data,
    placeholderData: keepPreviousData,
  });
}

function useInvalidateServices() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['services'] });
}

export function useCreateService() {
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: async (input: CreateServiceInput) =>
      (await api.post<ItemResponse<ServiceDto>>('/services', input)).data.data,
    meta: { silent: true },
    onSuccess: invalidate,
  });
}

/** `silent` for forms that show their own errors; quick status changes use the toast. */
export function useUpdateService({ silent = false } = {}) {
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateServiceInput }) =>
      (await api.patch<ItemResponse<ServiceDto>>(`/services/${id}`, input)).data.data,
    meta: { silent },
    onSuccess: invalidate,
  });
}

export function useDeleteService() {
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/services/${id}`);
    },
    onSuccess: invalidate,
  });
}
