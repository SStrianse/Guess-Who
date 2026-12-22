import { errorResponse, json } from "@/lib/http";
import { listLiveLeaderboard, listSlidesArchive } from "@/lib/leaderboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [live, archive] = await Promise.all([listLiveLeaderboard(), listSlidesArchive()]);
    return json({ live, archive, rows: live });
  } catch (error) {
    return errorResponse(error);
  }
}
