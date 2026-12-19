import { Router } from 'express';

/**
 * Everything under /api/v1. Each module mounts its own router here, e.g.
 *   apiRouter.use('/incidents', incidentsRouter);
 */
export const apiRouter = Router();
