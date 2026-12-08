import { Hono, type Context } from 'hono';
import type { ApiError } from '../shared/types';
import { buildServices, type Infrastructure } from './container';
import type { AppEnv } from './http';
import { AppError } from './errors';
import { adminRoutes } from './routes/admin';
import { internalRoutes } from './routes/internal';
import { playerRoutes } from './routes/player';

/** Builds the HTTP app. `infrastructure` is injected so tests can run it against MemoryStore. */
export function createApp(infrastructure: () => Infrastructure) {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('services', buildServices(infrastructure()));
    await next();
  });

  app.route('/api', playerRoutes());
  app.route('/api/admin', adminRoutes());
  app.route('/internal', internalRoutes());

  app.notFound((c) => c.json<ApiError>({ error: { code: 'not_found', message: 'Not found.' } }, 404));
  app.onError((error, c) => handleError(error, c));
  return app;
}

function handleError(error: unknown, c: Context) {
  if (error instanceof AppError) {
    return c.json<ApiError>({ error: { code: error.code, message: error.message } }, error.status as 400);
  }
  if (error instanceof SyntaxError) {
    return c.json<ApiError>({ error: { code: 'bad_request', message: 'Malformed request.' } }, 400);
  }
  if (error instanceof Error && error.name === 'ConcurrencyError') {
    return c.json<ApiError>({ error: { code: 'conflict', message: 'Busy — please try again.' } }, 409);
  }
  // Never leak internals to the client.
  console.error('Unhandled error', error);
  return c.json<ApiError>({ error: { code: 'internal', message: 'Something went wrong. Please try again.' } }, 500);
}
