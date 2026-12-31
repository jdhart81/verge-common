// First words for a post, for someone facing an empty box (OD6 in docs/OPEN_DOOR.md). A press only
// fills the box; nothing is posted until the person presses Post. The phone apps carry the same list,
// and tests/commons-feed.test.mjs holds the three together.
export const POST_STARTERS = Object.freeze(['Hello, I’m new here. ', 'Today I saw ', 'On my land I ', 'Could anyone help with ']);
/** Offered only while the box is empty or holds an opener by itself, so nothing written is ever lost. @param {string} text */
export const mayStart = (text) => !text.trim() || POST_STARTERS.includes(text);
