import type { Metadata } from 'next';
import {
  InformationPage,
  accountRoutes,
  documentBranch,
} from '@/components/information-page';
import { FileArrival } from '@/components/file-arrival';
import { projectSupport } from '@/lib/project-support';
import { woodlandEnabled } from '@/lib/woodland-config.mjs';
import { DFM_SITE_URL } from '@/lib/dfm-site.mjs';
import { NO_CUT_BASIS, NO_CUT_RULE } from '@/lib/woodland-no-cut.mjs';

// The page says what this service offers right now, so it reads the woodland flag per request.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Woodland corridors · VergeCommon',
  description:
    'Map the corridor where the crown trees are never cut, so it can grow back into old growth, and plan every harvest in the woods around it so the corridor stays whole, with the open-source Dendritic Forest Management engine.',
};

const dfm = (path = '') => new URL(path, DFM_SITE_URL).href;

export default function WoodlandPage() {
  const open = woodlandEnabled();
  const contact = projectSupport.contactEmail;
  return (
    <InformationPage
      title="Old growth along the streams. Working woods around it."
      intro="Map the corridor where the crown trees are never cut, so it can grow back into old growth, and plan every harvest in the woods around it so the corridor stays whole."
    >
      <FileArrival />
      <aside className="notice" data-woodland-open={open ? 'yes' : 'no'}>
        {open
          ? 'Woodland projects are open on this service as part of the public beta. Start with one woodlot and nonsensitive records while your group checks its corridor layers.'
          : 'Woodland projects are being tested and are not yet open on this service. You can read the method now and tell us about a woodlot that could be first.'}
      </aside>
      <section id="no-cut">
        <h2>The crown trees are never cut</h2>
        <p>{NO_CUT_RULE}</p>
        <ul>
          <li>
            The corridor follows the streams, valleys and ridges in a branching
            pattern, like the veins of a leaf, and links the oldest woods
            that are left. Around it the woods stay working woods.
          </li>
          <li>
            A harvest plan that would take crown trees in the corridor, or
            break a link between core areas, is blocked. No vote can let it
            through: the units are drawn again outside the corridor.
          </li>
          <li>
            Light work is allowed inside it: thinning beneath the canopy,
            light removal of blowdown, removing invasive plants and planting
            native species.
          </li>
          <li>
            It works on any landscape. Where streams are few, the corridor
            follows ridges, swales, shorelines or hedgerows, and never-plowed
            prairie counts as old growth too.
          </li>
          <li>
            Each owner joins one woodlot at a time. A stretch counts as
            committed only after the owner’s consent is recorded and a second
            steward reviews it.
          </li>
          <li>
            Each woodlot then climbs one ladder: its care is agreed from a
            short set of questions, a forester confirms it on the ground, it is
            checked every few years, and the owner records what protects it
            for good.
          </li>
        </ul>
        <p>{NO_CUT_BASIS}</p>
      </section>
      <section>
        <h2>What a woodland project does</h2>
        <ul>
          <li>
            The old-growth spine comes first. It follows streams, valleys and
            ridges and links a co-op’s old-growth candidates, riparian cores and
            reserves. The engine drafts its corridors from mapped stream and
            ridge lines, shows where one disturbance would still cut a link,
            projects which links run through forest at old-growth age as stand
            ages and consent accrue, finds routes toward cooler ground, and
            names the woodlots whose owners’ consent would complete the next
            link.
          </li>
          <li>
            Old growth here means the place’s own species. A plantation, or a
            stand recorded as mostly introduced species, is never projected as
            old growth, and planting inside a corridor is permitted only with
            native species.
          </li>
          <li>
            The corridor is natural by default. A co-op can vote to add a
            shared trail for walking or biking, or disc golf, on a mapped
            stretch, but only where the corridor still holds, and only with
            the agreement of every owner whose woodlot it crosses.
          </li>
          <li>
            Stewards map core areas, retained corridors, roads, open water and
            road crossings, with a minimum corridor width and where it comes
            from. Another steward reviews them before they are used.
          </li>
          <li>
            Every member’s harvest or treatment plan is checked against the
            reviewed corridors before anyone starts a saw. A plan that takes
            crown trees in the corridor or breaks a link is blocked, with no
            override. A plan that passes still needs a second steward’s
            review.
          </li>
        </ul>
      </section>
      <section>
        <h2>What it does not establish</h2>
        <p>
          The check is structural: whether mapped retained forest of at least
          the minimum width links the same core areas after a plan as before.
          It does not establish that wildlife moves through a corridor, that
          populations stay genetically viable, that a stand is old growth or
          that a plan meets any regulation. Projections assume no fire, storm or
          new road. Stand age and origin are reported as recorded, never
          condition. Calling a stand old growth takes field evidence reviewed by
          someone other than the person who mapped it.
        </p>
      </section>
      {open ? (
        <section id="start">
          <h2>Start a woodland project</h2>
          <ol>
            <li>
              <a href={accountRoutes.register}>Create an account</a>, then
              create a co-op and invite the neighbors who share the woods.
            </li>
            <li>
              Add a project of the type <strong>Woodland (DFM corridors)</strong>.
              Draw the corridor layers, or upload a Landscape Package from the
              DFM mapping workspace or a forester’s GIS.
            </li>
            <li>
              Record each woodlot, its boundary and its holder’s pooling consent.
              A woodlot’s stretch of the spine counts as committed only after
              another steward reviews that consent.
            </li>
          </ol>
          <p>
            The <a href={`${documentBranch}/docs/WOODLAND.md`}>woodland guide</a>{' '}
            covers every step, limit and privacy rule.
          </p>
        </section>
      ) : null}
      <section id="first-woodlot">
        <h2>Have a woodlot that could be first?</h2>
        <p>
          The first season of{' '}
          <a href={dfm('unbroken/')}>Unbroken Woods</a> needs one owner or a
          small group of neighbors: woods you work, a harvest you are planning,
          and a willingness to have the corridor map and a forester’s review
          published. Exact boundaries stay private unless you choose otherwise.
        </p>
        {contact ? (
          <p>
            Email{' '}
            <a
              href={`mailto:${contact}?subject=${encodeURIComponent('Unbroken Woods woodlot')}`}
            >
              {contact}
            </a>{' '}
            with the town, the rough size of the woods and the harvest you have
            in mind. Leave out boundaries, parcel numbers and other private
            details until we talk.
          </p>
        ) : null}
      </section>
      <section>
        <h2>The open method</h2>
        <p>
          The corridor check and the spine come from{' '}
          <a href={DFM_SITE_URL}>Dendritic Forest Management</a>, an
          open-source (MIT) engine that anyone can run on the same data. Every
          result records the engine version and a checksum of its inputs.
          Woodland layers move between tools as a{' '}
          <a href={dfm('data-format/')}>Landscape Package</a>.
        </p>
      </section>
    </InformationPage>
  );
}
