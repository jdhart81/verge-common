// Every town in the United States, for the server only (TW5 in lib/valley-towns.mjs). It is about a
// megabyte, so no page carries it: a page asks /api/valley/places for the few names it needs.
// Importing this file puts the towns in. The names and places are the US Census Bureau's Gazetteer
// Files, 2024 (public domain); where a state has several townships of one name, the county is
// written with it ("Washington in Erie County").
import us from '../content/us-towns.json' with { type: 'json' };
import { addTowns } from './valley-towns.mjs';

export const STATE_NAMES = Object.freeze({ AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' });
addTowns(Object.entries(us.states).map(([short, packed]) => {
  const state = STATE_NAMES[short];
  return { state, short, towns: packed.split(';').map((one) => { const [name, lon, lat, size] = one.split('|'); return { name, state, label: `${name}, ${state}`, place: [Number(lon), Number(lat)], size: Number(size) }; }) };
}));
