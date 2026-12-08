import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { createApp } from './app';
import { DevvitPlatform } from './platform/DevvitPlatform';
import { DevvitRedisStore } from './storage/DevvitRedisStore';

const store = new DevvitRedisStore();
const platform = new DevvitPlatform();

const app = createApp(() => ({ store, platform }));

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
