// The guide on the valley page: a person says what matters to them, and the map does it
// (docs/PICK_YOUR_PART.md). Invariants (tests in tests/valley-words.test.mjs):
//  VW1 a sentence can only turn into one of the actions below. The pieces, the sizes and whether
//      the path joins up always come from lib/valley-part.mjs, never from a sentence or a model;
//  VW2 the answers to questions are the fixed texts below, so a guide can never promise anything;
//  VW3 everything the guide does can also be done by tapping, and the page works without it;
//  VW4 common wishes are understood on the person's own device. Only a sentence that is not may
//      go to the outside model, and only after the person agreed (self-hosted/valley-guide.mjs).
import { SIDES } from './valley-part.mjs';

export const ACTIONS = Object.freeze(['all', 'none', 'small', 'least', 'away', 'only_side', 'not_side', 'tell']);
export const TOPICS = Object.freeze({
  what: 'It is a plan for a path of old woods through the valley. Each owner decides about their own ground. The more parts that touch, the longer the path.',
  after: 'Your choice goes to your co-op’s stewards, so they can see where the path could go. Nothing changes on your land. Anything more is agreed with you first, step by step.',
  cutting: 'Adding a part changes nothing about what you may do on your land today. The plan is for these woods to be left to grow old, so if you want to keep cutting on a piece, leave that piece out or talk it over with a steward.',
  bound: 'No. Adding a part only says you are open to it. It is not a contract or an easement, and you can change it or take it back at any time.',
  seen: 'You and your co-op’s stewards see which pieces you added. Other members only learn how many neighbors have added a part, and only once there are three. Your part is drawn on the model for others only if you say yes to that.',
  money: 'There is no payment for adding a part, and none is promised.',
  animals: 'The map shows how woods lie on the land and whether they touch. It does not show that any animal uses them.',
});

/** VW1: a clean action, or null. Used on what the model says as well as on our own reading. */
export function cleanAction(input) {
  if (!input || typeof input !== 'object' || !ACTIONS.includes(input.do)) return null;
  if (input.do === 'only_side' || input.do === 'not_side') return SIDES.includes(input.side) ? { do: input.do, side: input.side } : null;
  if (input.do === 'tell') return Object.hasOwn(TOPICS, input.topic) ? { do: 'tell', topic: input.topic } : null;
  return { do: input.do };
}

const plain = (text) => ` ${String(text ?? '').toLowerCase().replaceAll('’', "'").replace(/[^a-z']+/g, ' ').trim()} `;
/** VW4: the wishes and questions understood on the device; null when the sentence is not one. */
export function understand(sentence) {
  const s = plain(sentence);
  if (!s.trim()) return null;
  const has = (...words) => words.some((w) => s.includes(` ${w} `) || (w.endsWith('*') && s.includes(` ${w.slice(0, -1)}`)));
  const side = SIDES.find((name) => has(name, `${name}ern`));
  const asks = /\?\s*$/.test(String(sentence)) || has('what', 'who', 'why', 'can i', 'will i', 'do i', 'does', 'is it', 'am i', 'how much', 'how do');
  if (asks) {
    if (has('paid', 'pay', 'money', 'payment*', 'cost*', 'tax*')) return { do: 'tell', topic: 'money' };
    if (has('cut', 'log', 'harvest*', 'firewood', 'timber', 'sugar*', 'tap')) return { do: 'tell', topic: 'cutting' };
    if (has('see', 'sees', 'private', 'public', 'know')) return { do: 'tell', topic: 'seen' };
    if (has('bound', 'binding', 'contract', 'easement', 'legal*', 'change my mind', 'undo', 'take it back', 'forever', 'commit*')) return { do: 'tell', topic: 'bound' };
    if (has('animal*', 'wildlife', 'bear*', 'moose', 'bobcat*', 'deer')) return { do: 'tell', topic: 'animals' };
    if (has('next', 'after', 'happens', 'then')) return { do: 'tell', topic: 'after' };
    if (has('what is this', 'what is it', 'what does this', 'corridor')) return { do: 'tell', topic: 'what' };
    return null;
  }
  const no = has('not', "don't", 'dont', 'except', 'without', 'away', 'avoid', 'leave out', 'keep out', 'far', 'keep off', 'stay off');
  if (side) return { do: no ? 'not_side' : 'only_side', side };
  if (no && has('house', 'home', 'yard', 'barn', 'road', 'driveway', 'sugarbush', 'sugar', 'maple*', 'field', 'garden', 'camp', 'pond', 'trail', 'pasture', 'woodlot')) return { do: 'away' };
  if (has('none', 'clear', 'start over', 'nothing', 'reset')) return { do: 'none' };
  if (no) return null;
  if (has('least', 'minimum', 'smallest', 'enough', 'join*', 'connect*', 'link*')) return { do: 'least' };
  if (has('small', 'little', 'bit', 'one piece', 'start', 'some')) return { do: 'small' };
  if (has('all', 'everything', 'every', 'whole', 'entire')) return { do: 'all' };
  return null;
}
