import { statfs } from 'node:fs/promises';
import { resolve } from 'node:path';

export interface DiskSpace {
  diskPath: string;
  /** Bytes available to the current user. */
  free: number;
  /** Total bytes on the filesystem. */
  size: number;
}

/**
 * Node-native replacement for `check-disk-space` (v4 is ESM-only and cannot be
 * required from this CommonJS server). `bavail` is the space available to
 * unprivileged users, which matches the previous package's `free` value.
 */
export async function checkDiskSpace(
  directoryPath: string,
): Promise<DiskSpace> {
  const stats = await statfs(directoryPath);
  return {
    diskPath: resolve(directoryPath),
    free: stats.bavail * stats.bsize,
    size: stats.blocks * stats.bsize,
  };
}
