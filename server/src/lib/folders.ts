/**
 * Folder rules compare lowercase paths with forward slashes, so
 * "D:\Work\Hive-Learning" matches the keyword "hive-learning".
 */
export function normalizePath(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}
