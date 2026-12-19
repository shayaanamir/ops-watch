import {
  createUserSchema,
  idParamsSchema,
  listUsersQuerySchema,
  updateUserSchema,
} from '@opswatch/shared';
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import * as controller from './users.controller';

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get('/', validate({ query: listUsersQuerySchema }), controller.list);
usersRouter.post('/', authorize('admin'), validate({ body: createUserSchema }), controller.create);
usersRouter.get('/:id', validate({ params: idParamsSchema }), controller.get);
usersRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateUserSchema }),
  controller.update,
);
