import type { BrowseEdit } from "../smx/popular";
import { getEditCatalog } from "./catalog";

const POPULAR_COUNT = 6;
const POPULAR_POOL_SIZE = 60;

export type { BrowseEdit as PopularEdit } from "../smx/popular";

// Draws from the most-liked edits, so the picks vary but stay well liked.
// Each song appears at most once.
export function pickPopularEdits(
  catalog: BrowseEdit[],
  random: () => number = Math.random,
): BrowseEdit[] {
  const pool = [...catalog]
    .sort((a, b) => b.likes - a.likes || b.playCount - a.playCount)
    .slice(0, POPULAR_POOL_SIZE);
  const picks: BrowseEdit[] = [];
  const songs = new Set<string>();

  while (pool.length > 0 && picks.length < POPULAR_COUNT) {
    const [edit] = pool.splice(Math.floor(random() * pool.length), 1);
    const song = `${edit.title}\n${edit.artist ?? ""}`;

    if (!songs.has(song)) {
      songs.add(song);
      picks.push(edit);
    }
  }

  return picks;
}

// The homepage is rebuilt at most every 10 minutes, which is how often the
// picks change.
export async function getPopularEdits(): Promise<BrowseEdit[]> {
  return pickPopularEdits(await getEditCatalog());
}
