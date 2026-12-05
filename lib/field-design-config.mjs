// Field designs are off unless both engine services are configured. Called only from server
// routes; never serialize env to clients. See docs/FIELD_DESIGN.md.
export function fieldDesignConfig(env = globalThis.process?.env ?? {}) {
  const { VERGE_DESIGN_HOST_URL: design, VERGE_SITE_HOST_URL: site, VERGE_DESIGN_HOST_TOKEN: token, VERGE_DESIGN_ENGINE_VERSION: version } = env;
  if (!design || !site || !token || !version) return null;
  return { designAddress: design, siteAddress: site, token, engineVersion: version };
}
