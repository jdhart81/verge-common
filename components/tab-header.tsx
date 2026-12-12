// UC6 (lib/site-nav.mjs): the one way every co-op tab opens.
import { tabIntro } from '@/lib/tab-intro.mjs';

export function TabHeader({ tab, label }: { tab: string; label: string }) {
  const intro = tabIntro(tab) as { title: string; lead: string } | null;
  if (!intro) return null;
  return (
    <header className="tab-header" data-tab-header={tab}>
      <p className="eyebrow">{label}</p>
      <h2 className="tab-title">{intro.title}</h2>
      <p className="tab-lead">{intro.lead}</p>
    </header>
  );
}
