declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    EVIDENCE: R2Bucket;
    /** Self-hosted only: reviewed valley plans (self-hosted/valley-plans.mjs). */
    VALLEY_PLANS?: { get(slug: string): Promise<import('@/lib/valley-plan.mjs').ValleyPlan | null> };
    GEOCODER_BASE_URL?: string;
  }
}
