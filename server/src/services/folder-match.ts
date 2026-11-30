import { normalizePath } from '../lib/folders.js';
import { prisma } from '../lib/prisma.js';

/**
 * Finds the project for a working folder. A rule matches when the normalized
 * folder path contains its keyword; when several match, the longest keyword
 * wins, so "hive-learning" beats "hive" for D:/work/hive-learning.
 */
export async function matchFolder(folder: string): Promise<{ id: number; name: string } | null> {
  const path = normalizePath(folder);
  if (!path) return null;

  const rules = await prisma.folderRule.findMany({
    include: { project: { select: { id: true, name: true, isActive: true } } },
  });

  const best = rules
    .filter((r) => path.includes(r.keyword))
    .sort((a, b) => b.keyword.length - a.keyword.length || Number(b.project.isActive) - Number(a.project.isActive))[0];

  return best ? { id: best.project.id, name: best.project.name } : null;
}
