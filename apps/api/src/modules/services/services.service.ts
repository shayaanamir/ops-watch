import type {
  CreateServiceInput,
  ListServicesQuery,
  Paginated,
  ServiceDto,
  TeamSummary,
  UpdateServiceInput,
} from '@opswatch/shared';
import type { QueryFilter } from 'mongoose';
import { NotFoundError } from '../../errors/AppError';
import { escapeRegex } from '../../utils/escapeRegex';
import { pageMeta, skipFor } from '../../utils/pagination';
import { diffFields, recordAudit, type AuditContext } from '../audit/audit.service';
import { TeamModel } from '../teams/team.model';
import { assertTeamRole, findTeamOrThrow } from '../teams/teams.access';
import { ServiceModel, type IService, type ServiceDocument } from './service.model';

export async function toServiceDtos(services: ServiceDocument[]): Promise<ServiceDto[]> {
  const teamIds = [...new Set(services.map((s) => String(s.team)))];
  const teams = await TeamModel.find({ _id: { $in: teamIds } }, { name: 1, slug: 1 });
  const byId = new Map<string, TeamSummary>(
    teams.map((t) => [t.id as string, { id: t.id as string, name: t.name, slug: t.slug }]),
  );
  return services.map((s) => ({
    id: s.id as string,
    name: s.name,
    description: s.description ?? null,
    team: byId.get(String(s.team)) ?? { id: String(s.team), name: 'Unknown team', slug: '' },
    tier: s.tier,
    runbookUrl: s.runbookUrl ?? null,
    status: s.status,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }));
}

export async function toServiceDto(service: ServiceDocument): Promise<ServiceDto> {
  const [dto] = await toServiceDtos([service]);
  return dto!;
}

export async function listServices(query: ListServicesQuery): Promise<Paginated<ServiceDto>> {
  const filter: QueryFilter<IService> = {};
  if (query.team) filter.team = query.team;
  if (query.status) filter.status = query.status;
  if (query.q) filter.name = new RegExp(escapeRegex(query.q), 'i');

  const [services, total] = await Promise.all([
    ServiceModel.find(filter).sort({ name: 1 }).skip(skipFor(query)).limit(query.limit),
    ServiceModel.countDocuments(filter),
  ]);
  return { data: await toServiceDtos(services), meta: pageMeta(query, total) };
}

export async function getService(id: string): Promise<ServiceDocument> {
  const service = await ServiceModel.findById(id);
  if (!service) throw new NotFoundError('Service not found');
  return service;
}

/** Team owners (and admins) create services for their team. */
export async function createService(
  input: CreateServiceInput,
  actor: Express.AuthenticatedUser,
  ctx: AuditContext,
): Promise<ServiceDocument> {
  const team = await findTeamOrThrow(input.team);
  assertTeamRole(team, actor, 'owner');
  const service = await ServiceModel.create(input);
  await recordAudit(ctx, {
    action: 'service.created',
    entity: 'Service',
    entityId: service.id as string,
  });
  return service;
}

const AUDITED_FIELDS = ['name', 'description', 'tier', 'runbookUrl', 'status'] as const;

function snapshot(s: ServiceDocument) {
  return {
    name: s.name,
    description: s.description ?? null,
    tier: s.tier,
    runbookUrl: s.runbookUrl ?? null,
    status: s.status,
  };
}

/**
 * Owners can change anything. Responders may change only the status, since they are the
 * ones on hand when a service degrades.
 */
export async function updateService(
  id: string,
  input: UpdateServiceInput,
  actor: Express.AuthenticatedUser,
  ctx: AuditContext,
): Promise<ServiceDocument> {
  const service = await getService(id);
  const team = await findTeamOrThrow(String(service.team));
  const statusOnly = Object.keys(input).every((key) => key === 'status');
  assertTeamRole(team, actor, statusOnly ? 'responder' : 'owner');

  const before = snapshot(service);
  service.set(input);
  await service.save();

  const diff = diffFields(before, snapshot(service), AUDITED_FIELDS);
  if (diff) {
    await recordAudit(ctx, { action: 'service.updated', entity: 'Service', entityId: id, diff });
  }
  return service;
}

export async function deleteService(
  id: string,
  actor: Express.AuthenticatedUser,
  ctx: AuditContext,
): Promise<void> {
  const service = await getService(id);
  const team = await findTeamOrThrow(String(service.team));
  assertTeamRole(team, actor, 'owner');
  await service.deleteOne();
  await recordAudit(ctx, {
    action: 'service.deleted',
    entity: 'Service',
    entityId: id,
    diff: { name: { from: service.name, to: null } },
  });
}
