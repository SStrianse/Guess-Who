export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  const status = typeof error === "object" && error && "status" in error ? Number((error as { status: number }).status) : 500;
  const message = error instanceof Error ? error.message : "Something went wrong";
  const safeStatus = status >= 400 && status < 600 ? status : 500;
  return json({ error: safeStatus === 500 ? "Something went wrong" : message }, safeStatus);
}

export function readToken(request: Request): string {
  return request.headers.get("x-player-token")?.trim() ?? "";
}
