import { authenticated, body, command, failure, guardOrigin, json, load, memberView, DomainError } from '@/server/workspaces';
import { fieldDesignConfig } from '@/lib/field-design-config.mjs';
import { designHost } from '@/server/design-host.mjs';
import { ACTIONS, designToSave } from '@/server/field-design.mjs';
import { createAllowance } from '@/lib/plan-allowance.mjs';

// PA1 to PA6: one record for this app process. It starts empty when the app restarts.
const allowance = createAllowance();

// Field designs for a member's own parcel through the two engine services. Every action is
// read-only except `save`, which keeps one layout of a finished plan with the parcel through the
// ordinary workspace command, with the design rebuilt on the server from the checked receipt.
// Off unless the services are configured. See docs/FIELD_DESIGN.md.
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const config = fieldDesignConfig();
    if (!config) throw new DomainError('Field designs are not enabled.', 404);
    const data = await body(request);
    const hosts = {
      designHost: designHost({ address: config.designAddress, token: config.token }),
      siteHost: designHost({ address: config.siteAddress, token: config.token }),
      engineVersion: config.engineVersion,
      today: new Date().toISOString().slice(0, 10),
    };
    if (data.action === 'save') {
      const { state } = await load(data.id);
      const fieldDesign = await designToSave(state, user.id, data, hosts);
      const saved = await command(
        data.id,
        user,
        { op: 'save_field_design', payload: { parcelId: data.parcelId, jobId: data.jobId, layoutId: data.layoutId }, requestId: data.requestId },
        data.version,
        { fieldDesign },
      );
      return json({ ...memberView(saved.state, user.id), version: saved.version });
    }
    const action = ACTIONS[data.action as keyof typeof ACTIONS];
    if (!action) throw new DomainError('Unknown field-design action.', 400);
    const { state, row } = await load(data.id);
    const now = Date.now();
    const refusal =
      data.action === 'plan'
        ? allowance.mayPlan(user.id, Array.isArray(data.layouts) ? data.layouts.length : 0, now)
        : data.action === 'start'
          ? allowance.mayRead(user.id, now)
          : null;
    if (refusal && !('ok' in refusal)) throw new DomainError(refusal.message, refusal.status);
    const result = await action(state, user.id, data, hosts);
    if (data.action === 'plan') allowance.planStarted(user.id, result.jobId, now);          // PA4: only once accepted
    if (data.action === 'status' && result.finished) allowance.planEnded(user.id, result.jobId);
    return json({ fieldDesign: result, version: row.version });
  } catch (e) {
    return failure(e);
  }
}
