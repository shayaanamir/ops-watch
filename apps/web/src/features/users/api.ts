import type {
  AuthUser,
  CreateUserInput,
  ItemResponse,
  Paginated,
  UpdateUserInput,
} from '@opswatch/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';

export interface UsersParams {
  q?: string;
  page?: number;
  limit?: number;
  includeInactive?: boolean;
}

export function useUsers(params: UsersParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.users(params),
    queryFn: async () => {
      const { includeInactive, ...rest } = params;
      const res = await api.get<Paginated<AuthUser>>('/users', {
        params: { ...rest, includeInactive: includeInactive ? 'true' : undefined },
      });
      return res.data;
    },
    placeholderData: keepPreviousData,
    enabled: options.enabled,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateUserInput) =>
      (await api.post<ItemResponse<AuthUser>>('/users', input)).data.data,
    meta: { silent: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateUserInput }) =>
      (await api.patch<ItemResponse<AuthUser>>(`/users/${id}`, input)).data.data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}
