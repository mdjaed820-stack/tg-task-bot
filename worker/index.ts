import { createTaskBotApp } from '../lib/api/hono-app';
import type { TaskBotEnv } from '../lib/db/types';

interface WorkerEnv extends TaskBotEnv {
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
}

const workerHandler = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    // Route all API traffic directly through Hono v5 + Cloudflare D1
    if (url.pathname.startsWith('/api/')) {
      const api = createTaskBotApp(env);
      return api.fetch(request);
    }

    // Serve Next.js static assets & pages on free *.workers.dev subdomain
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Task Bot assets binding not configured.', { status: 404 });
  },
};

export default workerHandler;
