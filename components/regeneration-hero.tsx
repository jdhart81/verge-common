import { StorySteps } from '@/components/story-steps';
import { getHomeStrings, type HomeLocale } from '@/lib/i18n/home';
import {
  REGEN_SCENES,
  regenerationStory,
} from '@/self-hosted/regeneration-story.mjs';

// The one picture of the home page: the regeneration story (RS1-RS8) with its heading, the six
// steps of how a co-op works and the "illustration only" note, as one figure (HS1-HS4).
export function RegenerationHero({ locale = 'en' }: { locale?: HomeLocale }) {
  const t = getHomeStrings(locale);
  const steps = [
    { title: t.landscapeStepLand, caption: t.landscapeStoryValley },
    { title: t.landscapeStepEdge, caption: t.landscapeStoryEdge },
    { title: t.landscapeStepSketch, caption: t.landscapeStoryPlan },
    { title: t.landscapeStepJoin, caption: t.landscapeStoryJoin },
    { title: t.landscapeStepAge, caption: t.landscapeStoryAge },
    { title: t.landscapeStepNext, caption: t.landscapeStoryNext },
  ];
  return (
    <figure className="home-story" lang={locale} aria-labelledby="story-title">
      <div className="home-story-head">
        <div>
          <p className="eyebrow">{t.landscapeHeading}</p>
          <h2 id="story-title">
            {t.regenTitleFirst} <em>{t.regenTitleSecond}</em>
          </h2>
        </div>
        <p>{t.regenIntro}</p>
      </div>
      <StorySteps
        steps={steps}
        times={[...REGEN_SCENES]}
        label={t.landscapeStepsLabel}
        again={t.landscapePlayAgain}
      >
        <div
          dangerouslySetInnerHTML={{
            __html: regenerationStory({ shape: 'wide', ids: 'home' }),
          }}
        />
      </StorySteps>
      <figcaption>
        <span>{t.landscapeCaptionMain}</span>
        <span>{t.regenNote}</span>
      </figcaption>
    </figure>
  );
}
