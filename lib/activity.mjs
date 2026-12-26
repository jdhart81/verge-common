import { publicWorkspace } from './network.mjs';
import { activityPath } from './activity-path.mjs';
export { activityPath } from './activity-path.mjs';
export function publicActivity(state, kind, id) {
  if (
    state.visibility !== 'public' ||
    !['project', 'event', 'update'].includes(kind)
  )
    return null;
  const coop = publicWorkspace(state);
  const record = coop[
    kind === 'project' ? 'projects' : kind === 'event' ? 'events' : 'updates'
  ].find((r) => r.id === id);
  if (!record || record.status === 'cancelled') return null;
  const project =
    kind === 'project'
      ? record
      : coop.projects.find((p) => p.id === record.projectId);
  return {
    // OJ8: the join policy only as the public projection states it
    coop: { id: coop.id, name: coop.name, region: coop.region, ...(coop.joinPolicy ? { joinPolicy: coop.joinPolicy } : {}) },
    kind,
    record,
    project,
    title:
      kind === 'event'
        ? record.title
        : kind === 'project'
          ? record.name
          // a post for the whole co-op belongs to no project
          : `${project?.name ?? coop.name} · Progress`,
    summary: record.summary ?? record.text,
    path: activityPath(coop.id, kind, id),
  };
}
