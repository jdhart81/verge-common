// Where each public data source reaches, so a member anywhere in the world is told plainly what
// works on their land before anything is asked of them or sent anywhere.
// Invariants (tests in tests/coverage.test.mjs; see docs/WORLDWIDE.md):
//  CV1 scored field and yard plans use United States data. The area they cover is the planning
//      engine's own box (the contiguous United States), and an outline counts only if every
//      corner lies inside it;
//  CV2 a member whose land lies outside is told so at the choice of plan, in plain words, with
//      what does work there. The choice cannot be started and nothing is sent;
//  CV3 the server refuses a field or yard plan outside that area itself, in the same words,
//      before it asks the planning services anything;
//  CV4 the aerial photo and the public stream lines are offered only where the Geological
//      Survey has them. Elsewhere the member is told, and no request is made;
//  CV5 a size is given in hectares first outside the United States and in acres first inside,
//      always with both;
//  CV6 a short start does not put land outside the United States in a United States co-op priced
//      in dollars. The country and currency come from the member's own browser region when it
//      names another country, and are otherwise left for the member to set.

// The planning engine's box (contour/site_builder.py, CONUS): west, south, east, north.
export const PLANNING_BOX = Object.freeze([-125.0, 24.0, -66.5, 49.5]);
// Where the Geological Survey's detailed photos and stream lines reach: the contiguous states,
// Alaska, Hawaii, and Puerto Rico with the US Virgin Islands.
export const SURVEY_BOXES = Object.freeze([PLANNING_BOX, [-180.0, 51.0, -129.0, 71.6], [-160.6, 18.8, -154.6, 22.4], [-67.4, 17.5, -64.4, 18.7]]);

export const PLANS_OUTSIDE = 'Scored field and yard plans use United States elevation, climate and soil records, and plant lists for three US regions, so they do not cover this land yet. Choose Woods: its sketches work anywhere in the world.';
export const PHOTO_OUTSIDE = 'Aerial photos come from the US Geological Survey and cover the United States only. The street map works everywhere.';
export const STREAMS_OUTSIDE = 'Public stream lines come from the US Geological Survey and cover the United States only. Use “Read streams from elevation” for a draft, draw the stream lines yourself, or add links.';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const inBox = ([west, south, east, north], [lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north;
const corners = (ring) => (Array.isArray(ring) ? ring.filter((p) => Array.isArray(p) && finite(p[0]) && finite(p[1])) : []);

/** CV1: true only when every corner of the outline lies inside the planning engine's box. */
export function plansCover(ring) {
  const points = corners(ring);
  return points.length >= 3 && points.length === (Array.isArray(ring) ? ring.length : 0) && points.every((point) => inBox(PLANNING_BOX, point));
}

/** CV4: true when a point is where the Geological Survey's photos and streams reach. */
export function surveyCovers(point) {
  return Array.isArray(point) && finite(point[0]) && finite(point[1]) && SURVEY_BOXES.some((box) => inBox(box, point));
}

/** The middle of an outline or of any list of points, or null. */
export function middle(ring) {
  const points = corners(ring);
  if (!points.length) return null;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** CV5: a size in both units, the local one first. */
export function sizeWords(squareMetres, point) {
  const show = (value) => (value >= 100 ? Math.round(value).toLocaleString('en-US') : value >= 10 ? value.toFixed(1) : value.toFixed(2));
  const acres = `${show(squareMetres / 4046.8564224)} acres`;
  const hectares = `${show(squareMetres / 10000)} hectares`;
  return point && !surveyCovers(point) ? `about ${hectares} (${acres})` : `about ${acres} (${hectares})`;
}

// The currency of each country or territory code that has one of its own in common use.
const CURRENCY = 'AD:EUR AE:AED AF:AFN AG:XCD AL:ALL AM:AMD AO:AOA AR:ARS AT:EUR AU:AUD AZ:AZN BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:BGN BH:BHD BI:BIF BJ:XOF BN:BND BO:BOB BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD EE:EUR EG:EGP ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GH:GHS GM:GMD GN:GNF GQ:XAF GR:EUR GT:GTQ GW:XOF GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IN:INR IQ:IQD IR:IRR IS:ISK IT:EUR JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KM:KMF KR:KRW KW:KWD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MG:MGA MK:MKD ML:XOF MM:MMK MN:MNT MR:MRU MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NE:XOF NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NZ:NZD OM:OMR PA:PAB PE:PEN PG:PGK PH:PHP PK:PKR PL:PLN PT:EUR PY:PYG QA:QAR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SI:EUR SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SY:SYP SZ:SZL TD:XAF TG:XOF TH:THB TJ:TJS TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TW:TWD TZ:TZS UA:UAH UG:UGX UY:UYU UZ:UZS VA:EUR VE:VES VN:VND VU:VUV WS:WST YE:YER ZA:ZAR ZM:ZMW ZW:ZWG';
export const CURRENCY_BY_REGION = Object.freeze(Object.fromEntries(CURRENCY.split(' ').map((pair) => pair.split(':'))));
export const NOT_SET = 'Not set yet';

/**
 * CV6: the country and currency a short start gives a new co-op. `locale` is the browser's own
 * (such as "en-GB"); `supported` are the currency codes this runtime can format.
 */
export function startPlace({ ring, locale = '', supported = Intl.supportedValuesOf('currency') } = {}) {
  const point = middle(ring);
  if (point && surveyCovers(point)) return { country: 'US', currency: 'USD' };
  let region = '';
  try {
    region = new Intl.Locale(String(locale)).maximize().region ?? '';
  } catch {
    region = '';
  }
  const currency = CURRENCY_BY_REGION[region];
  if (!region || region === 'US' || !currency || !supported.includes(currency)) return { country: NOT_SET, currency: 'USD' };
  let country = '';
  try {
    country = new Intl.DisplayNames(['en'], { type: 'region' }).of(region) ?? '';
  } catch {
    country = '';
  }
  return country && country !== region ? { country, currency } : { country: NOT_SET, currency: 'USD' };
}
