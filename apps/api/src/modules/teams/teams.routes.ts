import {
  addTeamMemberSchema,
  createTeamSchema,
  idParamsSchema,
  listTeamsQuerySchema,
  teamMemberParamsSchema,
  updateTeamMemberSchema,
  updateTeamSchema,
} from '@opswatch/shared';
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireTeamRole } from '../../middleware/requireTeamRole';
import { validate } from '../../middleware/validate';
import * as controller from './teams.controller';

export const teamsRouter = Router();

teamsRouter.use(authenticate);

// Every signed-in user can see every team.
teamsRouter.get('/', validate({ query: listTeamsQuerySchema }), controller.list);
teamsRouter.post('/', validate({ body: createTeamSchema }), controller.create);
teamsRouter.get('/:id', validate({ params: idParamsSchema }), controller.get);

// Changing a team needs its owner (or an admin).
teamsRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateTeamSchema }),
  requireTeamRole('owner'),
  controller.update,
);
teamsRouter.delete(
  '/:id',
  validate({ params: idParamsSchema }),
  requireTeamRole('owner'),
  controller.remove,
);

teamsRouter.post(
  '/:id/members',
  validate({ params: idParamsSchema, body: addTeamMemberSchema }),
  requireTeamRole('owner'),
  controller.addMember,
);
teamsRouter.patch(
  '/:id/members/:userId',
  validate({ params: teamMemberParamsSchema, body: updateTeamMemberSchema }),
  requireTeamRole('owner'),
  controller.updateMember,
);
// Members may remove themselves; removing someone else is checked in the service.
teamsRouter.delete(
  '/:id/members/:userId',
  validate({ params: teamMemberParamsSchema }),
  requireTeamRole('viewer'),
  controller.removeMember,
);
