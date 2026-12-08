import { WhenSeen } from '@/components/when-seen';
import { regenerationStory } from '@/self-hosted/regeneration-story.mjs';

// The regeneration story as a wide band on the home page (self-hosted/regeneration-story.mjs,
// RS1-RS7). The picture is drawing and style only; WhenSeen holds it until it is in view.
export function RegenerationBand({
  eyebrow,
  titleFirst,
  titleSecond,
  intro,
  note,
}: {
  eyebrow: string;
  titleFirst: string;
  titleSecond: string;
  intro: string;
  note: string;
}) {
  return (
    <section className="home-regen" aria-labelledby="regen-title">
      <WhenSeen className="home-regen-picture">
        <div
          dangerouslySetInnerHTML={{
            __html: regenerationStory({ shape: 'wide', ids: 'band' }),
          }}
        />
      </WhenSeen>
      <div className="wrap home-regen-copy">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="regen-title">
            {titleFirst}
            <br />
            <em>{titleSecond}</em>
          </h2>
        </div>
        <div>
          <p>{intro}</p>
          <p className="fine">{note}</p>
        </div>
      </div>
    </section>
  );
}
