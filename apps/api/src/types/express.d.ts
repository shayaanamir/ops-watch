import type { GlobalRole } from '@opswatch/shared';

declare global {
  namespace Express {
    /** The signed-in user, set by the authenticate middleware. */
    interface AuthenticatedUser {
      id: string;
      name: string;
      email: string;
      globalRole: GlobalRole;
    }

    interface Request {
      /** Set by the requestId middleware; echoed in the X-Request-Id header and error bodies. */
      requestId: string;
      /** The unparsed JSON body, kept so webhook signatures can be verified. */
      rawBody?: Buffer;
      /** Set by authenticate on protected routes. */
      user?: AuthenticatedUser;
    }
  }
}

export {};
