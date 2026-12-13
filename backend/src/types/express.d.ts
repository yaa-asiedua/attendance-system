import type { AuthContext } from '../auth/sessions.js';

declare global {
  namespace Express {
    interface Request {
      /** Set when the request carries a valid login pass. */
      auth?: AuthContext;
    }
  }
}

export {};
