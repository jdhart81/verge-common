/**
 * What one person can do on their own land today, for co-op pages with nothing on them yet.
 * The same rules as the phone apps (ios/VergeCommon/SeasonGuide.swift, core/SeasonGuide.kt), and
 * the same content, content/season-activities.json.
 *   SA5 the season follows the calendar month, half a year away south of the equator
 *   SA6 one suggestion per season stays for a week, then moves on
 *   SA7 a co-op is quiet only when it has made no project, event or update public
 */
const SEASONS = /** @type {const} */ (['winter', 'spring', 'summer', 'autumn']);

/** The region in a language tag such as en-NZ, or an empty string. @param {string | undefined} language */
export function regionOf(language) {
  return /-([A-Z]{2})\b/.exec(language ?? '')?.[1] ?? '';
}
/** @param {{southern: string[]}} guide @param {number} time @param {string} region */
export function seasonAt(guide, time, region) {
  const north = Math.floor(((new Date(time).getMonth() + 1) % 12) / 3);
  return SEASONS[(north + (guide.southern.includes(region) ? 2 : 0)) % 4];
}
/**
 * @template {{seasons: string[]}} T
 * @param {{activities: T[]}} guide @param {string} season @param {number} time
 * @returns {T}
 */
export function activityFor(guide, season, time) {
  const choices = guide.activities.filter((a) => a.seasons.includes(season));
  return choices[Math.floor(time / 604_800_000) % choices.length];
}
/** @param {{projects: unknown[], updates: unknown[], events?: unknown[]}} coop */
export function isQuiet(coop) {
  return !coop.projects.length && !coop.updates.length && !coop.events?.length;
}
