const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? "";

export function withBasePath(path: string): string {
  if (!path.startsWith("/")) return path;
  return `${basePath}${path}`;
}

export function apiUrl(path: string): string {
  return `${apiBase}${path}`;
}
