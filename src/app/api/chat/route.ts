import { listLobbyChat, postLobbyChat } from "@/lib/chat";
import { errorResponse, json } from "@/lib/http";
import { clientKey, takeLimit } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ messages: await listLobbyChat() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await takeLimit(`chat:${clientKey(request)}`, 12, 1, "Too many chat messages right now. Try again in a minute.");
    const body = (await request.json()) as { name?: string; text?: string };
    const message = await postLobbyChat(String(body.name ?? ""), String(body.text ?? ""));
    return json({ message });
  } catch (error) {
    return errorResponse(error);
  }
}
