// Lenovo BIOS IDs consist of a family and a two-character code that counts up: "N3AET93W" is family
// N3AE, code 93. After 99 follows A0, so codes are ordered as text. Used by the generator and the app.
const PATTERNS = [
  // ThinkPad "N3AET93W", ThinkCentre and ThinkStation "M1XKT63A"
  /^([A-Z0-9]{3}[A-Z])T([0-9A-Z]{2})[A-Z]$/,
  // Older ThinkPad "JDET69WW", IdeaPad and ThinkBook "J2CN40WW", older ThinkCentre "FBKTE0AUS"
  /^([A-Z0-9]{4})([0-9A-Z]{2})(?:WW|A|AUS)$/,
];

const match = (patterns, text) => {
  for (const pattern of patterns) {
    const found = pattern.exec(text);
    if (found) return { id: text, family: found[1], code: found[2] };
  }
  return null;
};

export const parseBiosId = (text) => match(PATTERNS, text.trim().toUpperCase());

/** BIOS level of a Lenovo package: "N3AET93*", "EGCN41W*" or "A8CN47WW(V3.00)". The ID has no suffix. */
export function parseBiosLevel(text) {
  const level = text.trim().toUpperCase().replace(/\(.*$|\*$/, '');
  const [, prefix, code] = /^([A-Z0-9]{3}[A-Z]T)([0-9A-Z]{2})[A-Z]?$/.exec(level) ?? /^([A-Z0-9]{4})([0-9A-Z]{2})W{0,2}$/.exec(level) ?? [];
  return prefix ? { id: prefix + code, family: prefix.slice(0, 4), code } : null;
}

/** Compares numbers such as "1.9" and "1.10". Null if they do not have the same number of parts. */
export function compareNumbers(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  if (left.length !== right.length) return null;
  for (const [index, value] of left.entries()) {
    if (value !== right[index]) return value < right[index] ? -1 : 1;
  }
  return 0;
}

/** Compares two versions of the same family: by ID if both have one, otherwise by number. */
export function compareBios(a, b) {
  if (a.code && b.code) return a.code === b.code ? 0 : a.code < b.code ? -1 : 1;
  return a.number && b.number ? compareNumbers(a.number, b.number) : null;
}
