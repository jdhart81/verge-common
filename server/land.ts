// The writing side of the land map (lib/land-map.mjs, MP4 to MP6).
import { addLand } from '@/lib/land-map.mjs';
import { woodlandEnabled } from '@/lib/woodland-config.mjs';
import { command, CONFLICT, createCoop, DomainError, load } from '@/server/workspaces';

export async function addLandFor(user: { id: string }, input: Record<string, unknown>) {
  const run = {
    load: async (id: string) => {
      const { row, state } = await load(id);
      return { state, version: row.version };
    },
    create: async (requestId: string, payload: Record<string, unknown>) =>
      (await createCoop(user, requestId, payload)).id,
    command: (id: string, op: string, payload: Record<string, unknown>, requestId: string, version: number) =>
      command(id, user, { op, payload, requestId }, version),
  };
  for (let attempt = 1; ; attempt++) {
    try {
      return await addLand(input, user.id, run, { woodland: woodlandEnabled() });
    } catch (e) {
      // MP5: every step is answered once, so starting again repeats nothing
      if (attempt < 5 && e instanceof DomainError && e.message === CONFLICT) continue;
      throw e;
    }
  }
}
