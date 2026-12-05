import { authenticated, body, failure, guardOrigin, json, load, DomainError } from '@/server/workspaces';
import { fieldDesignConfig } from '@/lib/field-design-config.mjs';
import { designHost } from '@/server/design-host.mjs';
import { ACTIONS } from '@/server/field-design.mjs';

// Read-only: field designs for a member's own parcel through the two engine services. No state
// change, no audit entry. Off unless the services are configured. See docs/FIELD_DESIGN.md.
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const config = fieldDesignConfig();
    if (!config) throw new DomainError('Field designs are not enabled.', 404);
    const data = await body(request);
    const action = ACTIONS[data.action as keyof typeof ACTIONS];
    if (!action) throw new DomainError('Unknown field-design action.', 400);
    const { state, row } = await load(data.id);
    const result = await action(state, user.id, data, {
      designHost: designHost({ address: config.designAddress, token: config.token }),
      siteHost: designHost({ address: config.siteAddress, token: config.token }),
      engineVersion: config.engineVersion,
      today: new Date().toISOString().slice(0, 10),
    });
    return json({ fieldDesign: result, version: row.version });
  } catch (e) {
    return failure(e);
  }
}
