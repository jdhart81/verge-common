// Names in place of record IDs in what a corridor check says.
// Imported and drawn features get a UUID as their ID and keep the label people know in `name`, and the
// engine's sentences use the ID. Rules, tested in tests/feature-names.test.mjs:
//   FN1 an ID is replaced only when it belongs to a mapped feature or a unit of this plan that has a name;
//   FN2 nothing else in the sentence changes, and nothing stored changes: this is for the screen only;
//   FN3 woodlots are never looked up here, so a neighbor's woodlot is not named by it.

/** ID to name for the features of a set of layers and, optionally, a plan's units. */
export function featureNames(layers, treatments = []) {
  const names = new Map();
  for (const f of [...Object.values(layers ?? {}).flat(), ...(treatments ?? [])]) {
    const id = f?.properties?.dfm_id, name = f?.properties?.name;
    if (typeof id === 'string' && id && typeof name === 'string' && name.trim()) names.set(id, name.trim());
  }
  return names;
}

/** A sentence with every known ID replaced by its name. */
export function withNames(sentence, names) {
  let out = String(sentence ?? '');
  // Longest first, so an ID that is part of another is not replaced inside it.
  for (const id of [...names.keys()].sort((a, b) => b.length - a.length)) if (out.includes(id)) out = out.split(id).join(names.get(id));
  return out;
}
