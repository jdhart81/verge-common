export const dynamic = 'force-dynamic';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  InformationPage,
  documentBranch,
  accountRoutes,
} from '@/components/information-page';
import { projectSupport } from '@/lib/project-support';

export const metadata: Metadata = {
  title: 'Privacy and visibility · VergeCommon',
  description:
    'How VergeCommon handles account information, shared conservation records, visibility and account deletion.',
};

export default function PrivacyPage() {
  return (
    <InformationPage
      title="Privacy, with clear boundaries."
      intro="Understand what your co-op shares, what stays private, and what happens when you leave. VergeCommon is operated by Viridis LLC until January 15, 2027, and by Viridis North LLC from that date."
    >
      <p>
        Updated December 25, 2026. This page summarizes the hosted public beta.
        The{' '}
        <a href={documentBranch + '/PRIVACY.md'}>
          full privacy and visibility policy
        </a>{' '}
        also describes the alternate hosting and field-processing tools.
      </p>
      <section>
        <h2>Sharing and optional browser reminders</h2>
        <p>
          Public activity cards show only chosen public text and coarse
          locations. Meeting instructions, member names, parcel boundaries and
          evidence files stay private. Completed-work cards require independent
          community review and an explicit publish step; they do not certify
          ecological outcomes.
        </p>
        <p>
          Member share links can include a source code. The join form explains
          that requesting membership records the source privately for
          participation reporting. It grants no access and uses no tracking
          cookie or outside analytics service. Founder, test and unclassified
          accounts are excluded from participant counts.
        </p>
        <p>
          Optional browser reminders store your subscription and delivery status
          privately. Apple, Google or Mozilla processes encrypted delivery.
          Notifications contain generic text, with no private co-op details.
          Choose batched updates or a weekly digest, disable each browser in
          Care &amp; participation, and check the test on your device. Reminders
          remain connected after sign-out; disable them on shared devices.
          Account deletion removes subscriptions. We do not send reminder
          emails.
        </p>
        <p>
          In the phone apps, “Tell me what’s new” is off until you turn it on.
          Your phone then asks VergeCommon a few times a day, with your sign-in,
          and writes the notification itself: who, what kind of news, and which
          co-op, never the words of a post. No push service is used, and nothing
          is sent about you beyond the request. Signing out turns it off.
        </p>
      </section>
      <section>
        <h2>Your account and access</h2>
        <p>
          We store your chosen username and display name, a salted password
          hash, and a hashed recovery code. No email address is required to
          join. Sessions and optional device or agent tokens are stored as
          hashes with expiry and revocation. Security events record the account
          ID, action and time without including your password, recovery code or
          token.
        </p>
        <p>
          When optional Google or Apple sign-in is enabled, the provider
          verifies your identity. We retain its account identifier and an
          encrypted token used to revoke authorization, plus an optional display
          name. Our local co-op database does not store the provider email
          address or merge accounts by email. Linking an existing account
          requires your password and explicit consent. Removing a link or
          deleting your account queues provider authorization revocation; a
          provider outage can delay that step after local access ends. A hashed
          provider identifier and timestamp prevent an older sign-in attempt
          from restoring a removed identity. Google and Apple process sign-in
          requests under their own privacy policies.
        </p>
        <p>
          When Supabase sign-in is enabled, Supabase also processes your
          provider identity, email address and basic profile for authentication.
          It can associate provider identities with the same verified email
          within its authentication service; this does not automatically join
          VergeCommon accounts or grant access to a co-op. The temporary
          Supabase session is closed after verification. Removing the final
          connected sign-in method queues deletion of the Supabase
          authentication profile; a profile still used by another connected
          sign-in is retained until its final link is removed. See{' '}
          <a href="https://supabase.com/privacy">Supabase’s privacy policy</a>.
        </p>
        <p>
          When email-link sign-in is enabled, your email address is sent to
          Supabase and its configured mail sender to deliver a one-time link.
          The link must be opened in the browser that requested it within ten
          minutes. VergeCommon temporarily stores a hash of the address for
          request matching and abuse limits, and retains the verified
          authentication identifier for returning sign-in. We do not publish
          your address or match it to an existing co-op account. Existing
          members must explicitly link email from their account settings.
        </p>
        <p>
          The hosted service keeps co-op records in a private database and
          uploaded evidence on its dedicated server, hosted by DigitalOcean in
          the United States. Operators manage that server and its backups. The
          host may process request metadata such as IP addresses, which are also
          used briefly for rate limiting. VergeCommon includes no advertising or
          application analytics tracker.
        </p>
        <p>
          The server keeps an access log for up to 90 days, to keep the service
          running and to look into abuse. Each line holds the time, your IP
          address, your browser or app, and the page or address asked for. When
          you search for a co-op, that address includes the words you searched
          for.
        </p>
        <p>
          When you look up a street address to find your land, our server sends
          the address to the US Census Bureau’s address finder, without your
          name, account or IP address. We do not store the address or write it
          in the access log.
        </p>
      </section>
      <section>
        <h2>Who can see your records</h2>
        <ul>
          <li>
            <strong>Public visitors:</strong> a co-op’s introduction, general
            region, active member count, and projects, updates and event
            summaries that have been explicitly made public. Public discovery
            does not expose exact land references, agreements, evidence, member
            identities, votes or financial records.
          </li>
          <li>
            <strong>Active members:</strong> their co-op’s projects,
            discussions, governance and financial records. Exact event
            instructions stay member-only. Organizers and stewards see RSVP
            names; other members see their own response and a total. A photo on
            a post is seen by the same people as the post. Members see how many
            neighbors said thanks for a post, not who they are.
          </li>
          <li>
            <strong>Submitters and stewards:</strong> parcel boundaries,
            agreements, field evidence, imagery jobs and results. Evidence
            downloads require the uploader or an active steward. Choose stewards
            you trust with sensitive material.{' '}
            A landowner can choose to show the outline of one piece of land to
            every member of their co-op, without its name, and can stop at any
            time.
          </li>
        </ul>
        <p>
          Organization profiles are self-reported. Public descriptions must not
          contain private addresses, sensitive habitat locations, personal
          information or confidential evidence. The software cannot establish
          that you have someone else’s consent to publish.
        </p>
        <p>
          A partner invitation shares the organization’s name, website and
          agreed role with the selected member. Their response, role and
          authority reference are visible to that representative and the co-op’s
          stewards. Private agreement files are not shared with them by the
          invitation. Participation does not verify the organization or give the
          representative additional permissions.
        </p>
      </section>
      <section>
        <h2>Reports, blocking and stewardship</h2>
        <p>
          The separate operator report form stores your description, category,
          referenced item and review status privately on the hosting server. A
          signed-in browser report is associated with your account and removed
          when that account is deleted. Reports sent without sign-in are linked
          only to a private receipt; contact the operator with that receipt for
          a privacy request. No email address is required. The receipt reveals
          status only, not report text. Operator decisions are recorded
          separately for accountability; reports and decisions also follow
          backup retention.
        </p>
        <p>
          Reports are visible to the reporting member and co-op stewards. Hidden
          content stays in moderation records; hiding is not deletion. Your
          personal block list is visible only to you. Blocking hides social
          updates, replies and events between the two members within that co-op,
          while shared governance records and public pages remain visible.
          Stewards retain access to moderation material.
        </p>
        <p>
          Transferring a co-op’s founder responsibility changes application
          administration. It does not transfer land rights, legal authority or
          financial records.
        </p>
      </section>
      <section>
        <h2>Maps, links and local tools</h2>
        <p>
          The optional background map contacts OpenFreeMap only after you choose
          to load it. The provider receives your IP address and tile requests
          revealing the viewed area; parcel overlays are drawn locally. Device
          location is requested only when you choose the location control.
        </p>
        <p>
          The land map, on the website and in the phone apps, can show where you
          are and draw your land as you walk its edge. It asks your device first,
          and uses your position only while the map is on your screen. It is not sent to VergeCommon or kept unless you press
          “Use my position” for a mark and save that mark. The apps never read it
          in the background. What is saved is the outline
          you review and confirm: that shows where your land is, so only you and
          the co-op’s stewards see it unless you choose to show it to members.
        </p>
        <p>
          Trees, places, lines and areas you mark on the map are yours alone.
          They are stored in your account, no steward or other member can see
          them, and deleting your account deletes them. In the phone apps a mark
          is kept on the phone first and sent when you save it or press Send. If
          you sign out with marks still waiting, those stay on that phone, hidden,
          until you sign in again. The phone also keeps map pictures you viewed or
          chose to save for places with no signal; signing out deletes them.
        </p>
        <p>
          “Slope and water” is worked out only when you ask, for land you
          recorded. VergeCommon’s server asks Amazon’s public elevation map for
          the squares around that land, each over a kilometre across. Your name,
          your internet address and the land’s outline are not sent.
        </p>
        <p>
          The landscape page shows a planned path, and you can pick the part you
          are open to adding. Looking, drawing and picking stay on your device.
          Its map comes from OpenFreeMap and its aerial photos from the US
          Geological Survey, which receive your IP address and the area you look
          at. “Look at this place in Google Maps” opens Google’s own site at
          that place, where Google’s terms apply. When you search for a town,
          VergeCommon’s server gets what you type. When you use where you are,
          or tap the map outside the landscape you are in, it gets the place
          rounded to about 10 km, to find the nearest town. Neither is kept. If you press “Show property lines”, the state’s
          public parcel map, hosted by Esri, receives your IP address and a box
          about 2 km across. When you add your part, the land’s outline and the
          pieces you chose are saved. Only you and the co-op’s stewards see
          them. Other members learn how many neighbors have added a part, and
          the acres together, only once there are three. You can take your part
          back at any time. If you type a wish the page does not understand, it
          asks before sending that one sentence to Anthropic, which runs the AI
          model. Your name, land and place are not sent, and VergeCommon keeps
          only a count.
        </p>
        <p>
          When a co-op’s region names a town we can map, or a steward picks
          one, a first map of its landscape is drawn by itself. VergeCommon’s
          server asks the US Geological Survey, the US Environmental Protection
          Agency and Amazon’s public elevation map for the landscape around one place, rounded to
          about a kilometer. No name, co-op or outline is sent. From the same kind of public maps,
          Viridis Conservation also prepares a draft plan for that town. It
          holds nothing from the co-op or its members. If you say yes
          to showing your part, its shape, with no name, is drawn on the co-op’s
          model once three neighbors have said yes, and it may go into the plan
          for your town. You can say no again at any time. What you mark on your
          land, such as old trees or a culvert, is seen only by you and the
          co-op’s stewards. On the page a co-op makes for its town, which a
          steward can open to anyone, there are only counts and those shapes.
        </p>
        <p>
          Satellite catalogue searches separately require confirmation before
          sending a parcel’s bounding box and a date window to Copernicus Data
          Space. Member identities, land references and consent documents are
          not sent. Revoking permission stops future searches for that boundary
          version but cannot erase previous requests to a provider.
        </p>
        <p>
          A plan for a field or a yard needs to know the ground. When you ask
          for one, and only if the land’s outline carries your permission to
          send its location outside VergeCommon, the outline goes to
          VergeCommon’s own planning services, which ask public United States
          government services about that spot: the Geological Survey for
          elevation at points inside the outline, the National Oceanic and
          Atmospheric Administration for nearby weather stations and their
          climate records, the Department of Agriculture’s soil survey for
          soil at points inside the outline, and the Census Bureau for the
          town, county and state of one point. Those services see our
          server’s address, not yours. Your name, land references and consent
          documents are not sent. Sketches for woods are worked out in your
          browser and send nothing.
        </p>
        <p>
          The aerial photo under a plan loads from the Geological Survey’s
          National Map only after you ask for it. That service receives your
          IP address and the area you look at; your outline and your plan are
          drawn locally. When a steward fetches an area’s public streams as
          first corridor lines, the steward’s browser sends the Geological
          Survey a rounded box around the area, larger than the land itself.
          When a steward reads stream lines from elevation instead, the
          steward’s browser asks Amazon’s public Terrain Tiles for the
          elevation map tiles that cover the area. Amazon receives the
          steward’s IP address and which tiles, each several kilometres
          across; the streams are worked out in the browser.
        </p>
        <p>
          Where a public parcel map is offered (Vermont so far), pressing
          “Show public parcel lines” makes your browser ask the Vermont
          Center for Geographic Information, whose parcel map is hosted by
          Esri, for the parcel outlines in a box about 2 km across around the
          middle of your map. They receive your IP address and that box. Only
          outlines are asked for: no owner names, addresses or values reach
          your browser. The outlines are drawn in your browser and are not
          sent to VergeCommon or kept; only an outline you choose becomes
          your own draft, which you save as you would one you drew.
        </p>
        <p>
          A co-op’s steward can also fetch the public parcel outlines around
          a woodland project’s corridor lines and store them with that
          project, so the co-op can see where its corridor plan would cross
          land whose owner has not joined. For each such parcel VergeCommon
          stores its outline from the public map and a number, and nothing
          else: no owner name, address, value or tax identifier is requested
          or kept. The outlines are shown to that co-op’s members only, are
          never published, and a steward can remove them at any time. If an
          outline of your land is held by a co-op and you want it removed,
          write to the address below.
        </p>
        <p>
          A co-op’s steward can also fetch two more public maps around a
          woodland project’s lines (Vermont so far): the State’s habitat
          blocks, from the Vermont Agency of Natural Resources, and road
          centre lines, from the Vermont Center for Geographic Information.
          Each receives the steward’s IP address and the box asked about.
          These maps show forest and roads, not people: only outlines, lines
          and a road class are requested and stored, and they are used to
          read where forest blocks could be joined.
        </p>
        <p>
          Where Design and Manage Pro is offered, payment is taken by Stripe
          on Stripe’s own pages. VergeCommon never sees or stores a card. We
          keep Stripe’s customer and subscription references, whether the
          subscription is live and when its paid period ends, and a count of
          the plans you have run. Deleting your account cancels a live
          subscription first.
        </p>
        <p>
          Pro members may be offered an AI design guide. It is an AI model
          run by Anthropic, it is always labelled as an AI guide, and it is
          off for you until you agree to it. Once you agree, each question
          you ask and the figures of the kept plan you ask about are sent to
          Anthropic to write the answer. Your name, your email, the name of
          your land and its location are not sent. VergeCommon keeps the
          time you agreed and a count of your questions; it does not keep
          the questions or the answers. You can stop using the guide at any
          time, which deletes the record of your agreement.
        </p>
        <p>
          Woodland projects, where enabled, keep corridor layers and treatment
          plans visible to active members. Old-growth spine analyses run on the
          co-op server and are not stored. Stewards see every woodlot in them.
          Other members see the woodlots they recorded and counts, and the
          build-out toward the next woodlots only as a co-op total; their
          projections use only planned join years they recorded. They never
          see another member’s woodlot, boundary, planned join year or place in
          the build-out order. Every member sees the share of the spine
          committed and which links between core areas it holds, which can
          indicate that the woodlots along a single route have consented. A
          recreation use proposed along the corridor, and a right-of-way or
          blowdown a steward records there, are shared co-op records visible
          to active members; which woodlots a route crosses is shown to
          stewards and to the members who recorded those woodlots, and other
          members see only how many holders must agree and how many have. An
          agroforestry edge band you record on your own woodlot is shown,
          with its map and species, to stewards and you; other members see
          only that a band exists, its kind and its area. Account deletion removes your treatment plans; a
          plan another member reviewed or voted on keeps only its status, the
          review decision and pseudonymous votes.
        </p>
        <p>
          The local planner keeps its plan in browser storage. The hypothetical
          co-op calculator keeps scenarios in page memory until exported.
          Neither writes to the shared co-op ledger. Downloads can contain
          private records; store and share them carefully. External links,
          GitHub and payment providers have their own privacy policies.
        </p>
      </section>
      <section>
        <h2>Optional email updates</h2>
        <p>
          Account sign-up does not require email. If enabled by the operator,
          the separate updates form sends a confirmation through Resend. Your
          address joins the list only after you open the encrypted link and
          submit its confirmation form within 48 hours. Opening the link alone
          does not subscribe you.
        </p>
        <p>
          Resend is our email processor and only subscriber system of record.
          Subscriber addresses are not stored in VergeCommon databases, logs or
          audit entries. The address is processed temporarily and encrypted in
          the private confirmation link. Campaigns include a Resend-hosted
          unsubscribe link. Open and click tracking are off; no tracking pixels
          or redirect links are added. Resend can retain delivery, bounce and
          suppression records.
        </p>
        <p>
          Email subscriptions are separate from accounts and account deletion.
          Use a campaign’s unsubscribe link to stop updates, or contact the
          operator to request deletion of the provider-held address.
        </p>
      </section>
      <section id="your-choices">
        <h2>Your choices and account deletion</h2>
        <p>
          From <a href={accountRoutes.account}>Your account</a>, you can export
          records available to you, change your password, revoke connected
          devices or agents, and{' '}
          <a href={accountRoutes.close}>permanently delete your account</a>.
          Deletion revokes access and removes your authored personal content,
          private land records, associated evidence and uploaded files. The
          native app also offers account deletion. It has a separate control for
          deleting journal drafts and prepared evidence stored on your device.
        </p>
        <p>
          Transfer founder responsibility from the co-op’s Members area before
          deleting a founder account when other active members remain. Shared
          numeric and governance structures may remain with account identities
          and attributable text removed; related financial recording is paused
          when necessary identifiers have been erased. Other members’ own text
          and copies already downloaded by others cannot be automatically
          removed by this action. Contact us if those records identify you.
        </p>
        <p>
          A minimal private deletion receipt keeps an opaque account identifier
          and time so restoring an older backup does not restore deleted account
          data. Existing backups are not instantly rewritten; any restoration
          must apply the current deletion ledger before the service reopens.
          Operators control backup access and retention. Removing a member or
          archiving a co-op is separate from deleting an account.
        </p>
        <p>
          {projectSupport.contactEmail ? (
            <>
              For account, privacy or record-removal requests, contact{' '}
              <a href={`mailto:${projectSupport.contactEmail}`}>
                {projectSupport.contactEmail}
              </a>
              . Do not include passwords or recovery codes.
            </>
          ) : (
            <>
              A private operator contact is being finalized. Keep beta records
              nonsensitive while this support route is pending.{' '}
              <Link href="/support/">See the current help options.</Link>
            </>
          )}
        </p>
      </section>
      <section>
        <h2>Photos and files in the phone apps</h2>
        <p>
          The iPhone and Android apps let you choose a photo, PDF or text file and
          review its destination before sharing it. Photos are resized and
          reencoded without the source metadata. PDF and text files keep their
          contents and metadata; check them for private details before sharing.
          A photo on a post, from the apps or the website, is redrawn first and
          the server removes any place, date and camera details that are left.
          What the photo itself shows is up to you. Taking your post back
          deletes its words and photo, unless a report about it is still open;
          copies can remain in backups for a while.
          The apps do not use your camera.
        </p>
        <p>
          Prepared evidence is saved in protected storage on your device,
          excluded from device backups, until you submit or remove it. Pending
          attempts belong to the account that prepared them. An interrupted
          attempt can be retried explicitly without creating another upload.
          Signing out or deleting your account does not erase local drafts; use
          the app’s separate local removal controls. Removing a local copy does
          not withdraw evidence already received by a co-op.
        </p>
        <p>
          Prepared discussion replies also stay in protected, account-bound
          device storage until you explicitly send them. They are excluded from
          device backups and journal exports. Interrupted submissions retain the
          same reply and retry identity; the app never sends them automatically.
          Confirmed success removes the local reply text and retains a receipt.
          Signing out or deleting your account does not remove these local
          copies. Use the separate reply-queue removal controls; removing a
          local copy does not delete a reply already posted to the group.
        </p>
      </section>
    </InformationPage>
  );
}
