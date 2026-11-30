#!/usr/bin/env node
// Host CLI for shared projects. Run it on the server, inside the app container:
//
//   node self-hosted/share-project.mjs add <folder>     copy a project in, private
//   node self-hosted/share-project.mjs share <token>    turn its link on
//   node self-hosted/share-project.mjs revoke <token>   turn its link off
//   node self-hosted/share-project.mjs list             every project and its state
//
// There is deliberately no HTTP route for any of this. See docs/SHARED_PROJECTS.md.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  addProject,
  listProjects,
  setShared,
  sharedProjectsRoot,
  SHARE_PREFIX,
} from './shared-projects.mjs';

const USAGE = `Usage:
  share-project.mjs add <folder>
  share-project.mjs share <token>
  share-project.mjs revoke <token>
  share-project.mjs list`;

export async function run(
  argv,
  {
    root = sharedProjectsRoot(
      resolve(process.env.VERGE_DATA_DIR || '.verge-data'),
    ),
    origin = process.env.VERGE_ORIGIN || 'https://vergecommon.com',
    out = console.log,
  } = {},
) {
  const link = (token) => `${origin}${SHARE_PREFIX}${token}/`;
  const [command, argument, ...rest] = argv;
  if (
    rest.length ||
    (command !== 'list' && !argument) ||
    (command === 'list' && argument)
  )
    throw Object.assign(new Error(USAGE), { usage: true });
  if (command === 'add') {
    const { token, project } = await addProject({ root, source: argument });
    out(
      `Added "${project.title}". It is private until you run: share ${token}`,
    );
    out(link(token));
    return token;
  }
  if (command === 'share' || command === 'revoke') {
    const project = await setShared({
      root,
      token: argument,
      shared: command === 'share',
    });
    out(
      command === 'share'
        ? `Shared "${project.title}". Anyone holding this link can open it:`
        : `Revoked "${project.title}". This link now returns Not found (browsers may keep a copy for up to 5 minutes):`,
    );
    out(link(argument));
    return argument;
  }
  if (command === 'list') {
    const projects = await listProjects({ root });
    if (!projects.length) out('No shared projects yet.');
    for (const p of projects)
      out(
        `${p.shared ? 'shared ' : 'private'}  ${link(p.token)}  ${p.title ?? `(unreadable: ${p.problem})`}`,
      );
    return projects;
  }
  throw Object.assign(new Error(USAGE), { usage: true });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = error.usage ? 64 : 1;
  }
}
