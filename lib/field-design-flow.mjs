// What the "Plan my land" screen shows, worked out from the member's view of the co-op and from
// what the field-design steps return (server/field-design.mjs). The screen draws this and
// nothing else. Invariants (tests in tests/field-design-flow.test.mjs):
//  FX1 only the viewer's own land is offered. Land with no boundary, or whose boundary does not
//      allow outside services, says what is missing and cannot be started. That permission is
//      the landowner's to give;
//  FX2 the screen asks one thing at a time, and the choices are exactly the ones the server
//      accepts;
//  FX3 every figure is shown with its label (derived, modelled, simulated, stated or measured),
//      and a verdict is shown whole: "confirmed (model)" is never shortened;
//  FX4 the engine's drawing is shown as a picture. It is never placed in the page as markup;
//  FX5 a plan always carries the note that it is a model result, and the lines naming whose
//      rules apply. The screen never says a plan is lawful;
//  FX6 a saved design is offered to accept, share or remove only to those the commands allow.
import { plainFigures } from './plan-words.mjs';
import { PLANS_OUTSIDE, plansCover } from './coverage.mjs';

export const LAND_COVER_CHOICES = Object.freeze([
  { id: 'cropland', label: 'Crop field', hint: 'Tilled or planted each year' },
  { id: 'hay_pasture', label: 'Hay or pasture', hint: 'Mown or grazed grass' },
  { id: 'native_grassland', label: 'Native grassland', hint: 'Never ploughed, or long restored' },
  { id: 'yard', label: 'Yard or house lot', hint: 'Lawn and garden around a home' },     // YS1
]);
// YS2: what a yard is told in place of a 40-year plan.
export const SKETCH_NOTE = 'This is a planting sketch: where a native hedge would go and how much of your lot it takes. Yards are not given carbon, money or a verdict.';
export const REGION_CHOICES = Object.freeze([
  { id: 'northeast', label: 'Northeast' },
  { id: 'central_plains', label: 'Central Plains' },
  { id: 'northern_rockies_valleys', label: 'Northern Rockies valleys' },
]);
// FX7: the engine has plant lists for these regions only; a member elsewhere is told so, and what still works.
export const REGION_NOTE = 'Plant lists exist for these three regions so far. If your land is somewhere else, a field or yard plan would be drawn with the wrong plants: press Start over and choose Woods, whose sketches work anywhere.';
export const MODEL_NOTE = 'Every figure is a model result, not a measurement of your land. "Confirmed (model)" means each success test held in every simulated run. It is not a guarantee.';
export const SVG_LIMIT = 400_000;

// FX1: the viewer's own land and whether a plan can start.
export function landChoices(view) {
  return (view?.parcels ?? [])
    .filter((parcel) => parcel.mine === true && parcel.status !== 'withdrawn')
    .map((parcel) => {
      const boundary = (parcel.boundaries ?? []).filter((item) => item.status !== 'rejected').at(-1);
      const drawn = !!boundary?.geometry?.coordinates?.[0];
      const allowed = drawn && boundary.externalSearchAllowed === true && !boundary.consentRevokedAt;
      const missing = !drawn ? 'boundary' : !allowed ? 'permission' : null;
      return {
        id: parcel.id,
        name: parcel.name || 'Unnamed land',
        drawn,                                                                       // OT3: an outline is enough to start
        ready: !missing,
        missing,
        ring: drawn ? boundary.geometry.coordinates[0] : null,                       // the owner's own outline, for woods (WO5)
        covered: drawn ? plansCover(boundary.geometry.coordinates[0]) : null,         // CV1: whether scored plans reach this land
        message: missing === 'boundary'
          ? 'Draw its boundary first, under Map & monitor.'
          : missing === 'permission'
            ? 'Elevation, climate and soil come from public services. Allow outside services for this boundary first, under Map & monitor. That choice is yours.'
            : '',
      };
    });
}

// OT1-OT3: Plan my land is open to every member. Woods need only an outline. A field or yard plan
// also needs the planning services switched on and the owner's permission for outside services on
// that outline; without either the choice is shown with its reason and nothing is sent.
export const FIELDS_OFF = 'Field and yard plans are not switched on for this site yet. Woods plans work now.';
export function fieldChoiceBlock(land, fieldsOn) {
  if (land?.covered === false) return PLANS_OUTSIDE;                                 // CV2: said first, wherever the site runs
  if (!fieldsOn) return FIELDS_OFF;
  if (land?.missing === 'permission') return land.message;
  return '';
}

// FX4: an engine drawing as a picture address, or null when it is not a plain SVG of sane size.
export function svgImage(svg) {
  if (typeof svg !== 'string' || svg.length > SVG_LIMIT || !/^\s*<svg[\s>]/i.test(svg)) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const percent = (share) => (Number.isFinite(share) ? `${Math.round(share * 1000) / 10}%` : null);
const number = (value) => (typeof value === 'number' && Number.isFinite(value)
  ? value.toLocaleString('en-US', { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2 })
  : value === null || value === undefined ? '' : String(value));

/** The ready layouts for a site, as cards. `site` is the `site` step's finished answer. */
export function optionCards(site) {
  const sketchOnly = site?.sketchOnly === true;                                     // YS2
  return {
    sketchOnly,
    placement: site?.placement ?? null,
    limit: site?.treeCoverLimit ?? null,                                            // PE3                                             // AB5: only the landowner's answer carries one
    note: sketchOnly ? SKETCH_NOTE : '',
    areaHa: number(site?.fieldAreaHa),
    areaValue: Number.isFinite(site?.fieldAreaHa) ? site.fieldAreaHa : null,        // the figure itself, for the share steps
    place: site?.jurisdiction?.lines ?? [],                                         // FX5
    limits: site?.limits ?? [],
    options: (site?.options ?? []).map((option) => ({
      id: option.id,
      title: option.title,
      summary: option.summary,
      layout: option.layout ?? null,
      treeShare: percent(option.preview?.figures?.treeShare),
      share: option.preview?.figures?.treeShare ?? null,                            // PE1: the engine's own figure
      label: option.preview?.label ?? 'derived',                                    // FX3
      image: svgImage(option.preview?.mapSvg),
      exceptions: option.preview?.exceptions ?? [],
      frame: option.preview?.frame ?? null,                                         // AB2: the engine's own geometry, for the photo view
    })),
    // a yard is not told about field layouts it was never going to get
    notOffered: (site?.notOffered ?? []).filter(({ id }) => !sketchOnly || id === 'hedge').map(({ id, reason }) => ({ id, reason })),
    jobLayouts: sketchOnly ? [] : (site?.jobLayouts ?? []),
  };
}


/** A finished plan, as cards. `result` is the `result` step's answer. */
export function planCards(result) {
  return {
    note: MODEL_NOTE,                                                               // FX5
    engine: result?.engine ? `${result.engine.name} ${result.engine.version}` : '',
    date: result?.date ?? '',
    layouts: (result?.layouts ?? []).map((layout) => layout.state === 'imported'
      ? {
          id: layout.id,
          label: layout.label,
          saved: false,
          verdict: String(layout.verdict),                                          // FX3: whole, as checked
          held: layout.verdict === 'confirmed (model)',
          figures: plainFigures(layout.figures),                                    // RW1 to RW5
          hedges: (layout.links ?? []).length,
          exceptions: layout.exceptions ?? [],
          failing: layout.failing ?? [],
        }
      : { id: layout.id, label: layout.label ?? layout.id, refused: true, reason: String(layout.reason ?? layout.error ?? 'This layout did not come back.') }),
  };
}

// FX6: the designs kept with the viewer's land, and those other members shared.
export function savedCards(view) {
  const parcels = new Map((view?.parcels ?? []).map((parcel) => [parcel.id, parcel]));
  return (view?.fieldDesigns ?? []).map((design) => {
    const parcel = design.parcelId ? parcels.get(design.parcelId) : null;
    const mine = parcel?.mine === true;
    return {
      id: design.id,
      label: design.label,
      verdict: String(design.verdict ?? ''),
      date: design.date ?? '',
      landName: parcel ? parcel.name || 'Unnamed land' : '',
      fromNeighbor: !parcel,
      proposal: !!parcel && design.accepted !== true,
      shared: design.shared === true,
      figures: plainFigures(design.figures).slice(0, 6),
      canAccept: mine && design.accepted !== true,
      canShare: mine && design.accepted === true,
      canRemove: !!parcel,
    };
  });
}
