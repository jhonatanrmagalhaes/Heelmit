export const MAX_COMPOSE_BYTES = 256 * 1024; // 256KB
export const MAX_DOCKERFILE_BYTES = 64 * 1024; // 64KB each
export const MAX_DOCKERFILES = 25;
export const MAX_TOTAL_UPLOAD_BYTES = 2 * 1024 * 1024; // 2MB

export function byteLength(s: string): number {
  return Buffer.byteLength(s, "utf8");
}
