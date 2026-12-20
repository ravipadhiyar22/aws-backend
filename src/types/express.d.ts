import { AuthUser } from './models.js';

export type { AuthUser } from './models.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
