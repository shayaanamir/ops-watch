import { loginSchema, registerSchema } from '@opswatch/shared';
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authLimiter, loginEmailLimiter } from '../../middleware/rateLimiters';
import { validate } from '../../middleware/validate';
import * as controller from './auth.controller';

export const authRouter = Router();

authRouter.post('/register', authLimiter, validate({ body: registerSchema }), controller.register);
authRouter.post(
  '/login',
  authLimiter,
  validate({ body: loginSchema }),
  loginEmailLimiter,
  controller.login,
);
// Refresh runs every ~15 minutes per open tab, so it only has the general API limit.
authRouter.post('/refresh', controller.refresh);
authRouter.post('/logout', controller.logout);
authRouter.get('/me', authenticate, controller.me);
