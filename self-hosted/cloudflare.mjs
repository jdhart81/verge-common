import { dataDir, getDatabase, d1Adapter, objectStore } from './storage.mjs';
import { planStore, plansRoot } from './valley-plans.mjs';
export const env = {
  get DB() {
    return d1Adapter(getDatabase());
  },
  EVIDENCE: objectStore(),
  VALLEY_PLANS: planStore(plansRoot(dataDir)),
};
