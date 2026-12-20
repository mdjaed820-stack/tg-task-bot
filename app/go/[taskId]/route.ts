import { handleViewRedirect } from '@/lib/api/redirect-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  return handleViewRedirect(request, taskId);
}
