import { errorResponse, json, readToken } from "@/lib/http";
import { act, getRoom } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const token = readToken(request);
    if (!token) return json({ error: "Missing player token" }, 401);
    const room = await getRoom(code, token);
    return json({ room });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const token = readToken(request);
    if (!token) return json({ error: "Missing player token" }, 401);
    const body = (await request.json()) as { action?: string; payload?: Record<string, unknown> };
    const room = await act(code, token, String(body.action ?? ""), body.payload ?? {});
    return json({ room });
  } catch (error) {
    return errorResponse(error);
  }
}
