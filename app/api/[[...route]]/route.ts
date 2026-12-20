import { createTaskBotApp } from '@/lib/api/hono-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const app = createTaskBotApp();

export async function GET(request: Request) {
  return app.fetch(request);
}

export async function POST(request: Request) {
  return app.fetch(request);
}

export async function PUT(request: Request) {
  return app.fetch(request);
}

export async function PATCH(request: Request) {
  return app.fetch(request);
}

export async function DELETE(request: Request) {
  return app.fetch(request);
}
