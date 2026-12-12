// VG1 (lib/viral-loop.mjs): the public name of a co-op a try starts from, read on the server, so
// the try page itself makes no request. Only a public co-op answers, through its public projection.
import { getD1 } from '@/db/d1';
import { publicWorkspace } from '@/server/workspaces';
import { coopFromSearch } from '@/lib/viral-loop.mjs';
import { coopMeta } from '@/lib/findable.mjs';

export async function publicCoopForTry(
  coop: string | string[] | undefined,
): Promise<{ id: string; name: string } | null> {
  const id = coopFromSearch(
    `coop=${encodeURIComponent(typeof coop === 'string' ? coop : '')}`,
  ) as string;
  if (!id) return null;
  try {
    const row = await getD1()
      .prepare(
        "SELECT state_json FROM workspaces WHERE id = ? AND visibility = 'public'",
      )
      .bind(id)
      .first<{ state_json: string }>();
    if (!row) return null;
    const projection = publicWorkspace(JSON.parse(row.state_json)) as {
      id?: string;
      name?: string;
    };
    return projection?.name ? { id, name: projection.name } : null;
  } catch {
    return null;
  }
}

// GS6 (lib/findable.mjs): the title and description of a public co-op's own page.
export async function publicCoopMeta(
  coop: string | string[] | undefined,
): Promise<{ title: string; description: string; path: string } | null> {
  const id = coopFromSearch(
    `coop=${encodeURIComponent(typeof coop === 'string' ? coop : '')}`,
  ) as string;
  if (!id) return null;
  try {
    const row = await getD1()
      .prepare(
        "SELECT state_json FROM workspaces WHERE id = ? AND visibility = 'public'",
      )
      .bind(id)
      .first<{ state_json: string }>();
    if (!row) return null;
    return coopMeta({ ...JSON.parse(row.state_json), id }) as {
      title: string;
      description: string;
      path: string;
    } | null;
  } catch {
    return null;
  }
}
