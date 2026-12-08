import type { Context } from 'hono';
import type { Services } from './container';

export type AppEnv = { Variables: { services: Services } };

/** Reads a JSON body, treating an empty body as {}. */
export async function readJson(c: Context): Promise<unknown> {
  const text = await c.req.text();
  if (!text) return {};
  return JSON.parse(text) as unknown;
}

export function isPreview(c: Context): boolean {
  return c.req.query('preview') === '1';
}
