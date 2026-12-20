import { Router } from 'express';
import { integrationsRouter } from './modules/alerts/alerts.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { authRouter } from './modules/auth/auth.routes';
import { incidentsRouter } from './modules/incidents/incidents.routes';
import { oncallRouter } from './modules/oncall/oncall.routes';
import { servicesRouter } from './modules/services/services.routes';
import { teamsRouter } from './modules/teams/teams.routes';
import { usersRouter } from './modules/users/users.routes';

/** Everything under /api/v1. Each module mounts its own router here. */
export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/teams', teamsRouter);
apiRouter.use('/services', servicesRouter);
apiRouter.use('/incidents', incidentsRouter);
apiRouter.use('/audit-logs', auditRouter);
apiRouter.use('/oncall', oncallRouter);
apiRouter.use('/integrations', integrationsRouter);
