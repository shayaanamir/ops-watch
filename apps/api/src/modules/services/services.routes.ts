import {
  createServiceSchema,
  idParamsSchema,
  listServicesQuerySchema,
  updateServiceSchema,
} from '@opswatch/shared';
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import * as controller from './services.controller';

export const servicesRouter = Router();

servicesRouter.use(authenticate);

// Team-role checks need the service's team, so they happen in the service layer.
servicesRouter.get('/', validate({ query: listServicesQuerySchema }), controller.list);
servicesRouter.post('/', validate({ body: createServiceSchema }), controller.create);
servicesRouter.get('/:id', validate({ params: idParamsSchema }), controller.get);
servicesRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateServiceSchema }),
  controller.update,
);
servicesRouter.delete('/:id', validate({ params: idParamsSchema }), controller.remove);
