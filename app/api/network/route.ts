import { getD1 } from '@/db/d1';
import { json, failure, publicWorkspace } from '@/server/workspaces';
import { valleyCard } from '@/server/valley';
import { directoryQuery, directoryPage } from '@/lib/network-directory.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      const row = await getD1()
        .prepare(
          "SELECT state_json FROM workspaces WHERE id = ? AND visibility = 'public'",
        )
        .bind(id)
        .first<{ state_json: string }>();
      if (!row) return json({ error: 'Public co-op not found.' }, 404);
      const coop = publicWorkspace(JSON.parse(row.state_json)) as { design?: string };
      const valley = await valleyCard({ design: coop.design ? { kind: 'public', url: coop.design } : undefined }, null);
      return json({ coop: { ...coop, ...(valley ? { valley } : {}) } });
    }
    let query;
    try { query = directoryQuery(url.searchParams); }
    catch (e) { return json({ error: e instanceof Error ? e.message : 'Invalid directory query.' }, 400); }
    const rows = await getD1()
      .prepare(query.sql)
      .bind(...query.values)
      .all<{ id: string; state_json: string; updated_at: number }>();
    const page = directoryPage(rows.results, query.limit, publicWorkspace, query.search);
    const coops = await Promise.all(page.coops.map(async (c: { design?: string }) => {
      const valley = c.design ? await valleyCard({ design: { kind: 'public', url: c.design } }, null) : null;
      return valley ? { ...c, valley } : c;
    }));
    return json({ ...page, coops });
  } catch (e) {
    return failure(e);
  }
}
