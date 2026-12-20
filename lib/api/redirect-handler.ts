import { getRepository, getRuntimeEnv } from '../db';
import type { TaskBotEnv } from '../db/types';
import { verifySessionToken } from '../crypto';
import { parseCookieHeader, SESSION_COOKIE_NAME } from '../oauth';
import { isValidTgId, sanitizeHttpUrl } from '../security';

/**
 * Handles GET /go/:taskId?uid=<telegram_id>
 * 1. Validates taskId and target URL (prevents open redirects).
 * 2. Logs the click/visit in D1 `task_clicks`.
 * 3. For active `view_redirect` tasks, marks completed and credits reward once per user.
 * 4. Returns a 302 Redirect directly to the Telegram post URL.
 */
export async function handleViewRedirect(
  request: Request,
  taskIdParam: string,
  workerEnv?: Partial<TaskBotEnv>
): Promise<Response> {
  const taskId = Number(taskIdParam);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return new Response('Invalid task link.', { status: 400 });
  }

  const env = getRuntimeEnv(workerEnv);
  const repo = getRepository(env);
  const task = await repo.getTaskById(taskId);
  if (!task) {
    return new Response('Task not found.', { status: 404 });
  }

  const safeTarget = sanitizeHttpUrl(task.target_url);
  if (!safeTarget) {
    return new Response('Task destination URL is invalid.', { status: 400 });
  }

  const url = new URL(request.url);
  const queryUid = (url.searchParams.get('uid') || '').trim();
  let resolvedUid = '';

  if (queryUid && (isValidTgId(queryUid) || /^g_[a-zA-Z0-9]{4,32}$/.test(queryUid))) {
    resolvedUid = queryUid;
  } else {
    const cookies = parseCookieHeader(request.headers.get('cookie'));
    const session = await verifySessionToken(cookies[SESSION_COOKIE_NAME], env);
    if (session?.uid) {
      resolvedUid = session.uid;
    }
  }

  if (resolvedUid && task.status === 'active' && task.task_type === 'view_redirect') {
    try {
      const user = await repo.getUserByTgId(resolvedUid);
      if (user && user.is_banned !== 1) {
        await repo.recordTaskClick(task.id, user.tg_user_id);
        const config = await repo.getPublicConfig(env);
        await repo.completeVerifiedTask(
          task.id,
          user.tg_user_id,
          'Verified post view redirect',
          config.referral_bonus_percent
        );
      }
    } catch {
      // Even if slots are filled or already claimed, always complete the 302 redirect smoothly
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: safeTarget,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
