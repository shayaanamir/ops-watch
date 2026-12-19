import type { ListTeamsQuery } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { auditContext } from '../audit/audit.service';
import { findTeamOrThrow } from './teams.access';
import * as teamsService from './teams.service';

type TeamParams = { id: string };
type MemberParams = { id: string; userId: string };

export const list: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListTeamsQuery;
  res.json(await teamsService.listTeams(query, currentUser(req)));
};

export const get: RequestHandler<TeamParams> = async (req, res) => {
  res.json({ data: await teamsService.toTeamDto(await findTeamOrThrow(req.params.id)) });
};

export const create: RequestHandler = async (req, res) => {
  const ctx = { ...auditContext(req), actorId: currentUser(req).id };
  const team = await teamsService.createTeam(req.body, ctx);
  res.status(201).json({ data: await teamsService.toTeamDto(team) });
};

export const update: RequestHandler<TeamParams> = async (req, res) => {
  const team = await teamsService.updateTeam(req.params.id, req.body, auditContext(req));
  res.json({ data: await teamsService.toTeamDto(team) });
};

export const remove: RequestHandler<TeamParams> = async (req, res) => {
  await teamsService.deleteTeam(req.params.id, auditContext(req));
  res.status(204).end();
};

export const addMember: RequestHandler<TeamParams> = async (req, res) => {
  const team = await teamsService.addMember(req.params.id, req.body, auditContext(req));
  res.status(201).json({ data: await teamsService.toTeamDto(team) });
};

export const updateMember: RequestHandler<MemberParams> = async (req, res) => {
  const { id, userId } = req.params;
  const team = await teamsService.updateMemberRole(id, userId, req.body.role, auditContext(req));
  res.json({ data: await teamsService.toTeamDto(team) });
};

export const removeMember: RequestHandler<MemberParams> = async (req, res) => {
  const { id, userId } = req.params;
  const team = await teamsService.removeMember(id, userId, currentUser(req), auditContext(req));
  res.json({ data: await teamsService.toTeamDto(team) });
};
