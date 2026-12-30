// Names and versions of Apple. Shared by the generator and the app, because both have to recognize the same models.

/** Until Catalina, the second number of macOS named the major version. */
export const majorOf = (version) => Number(/^10\.\d+/.exec(version)?.[0] ?? version.split('.')[0]);

/** Radio, region and storage variants, which run the same versions. */
const VARIANTS = /\b(?:wi-?fi|cellular|global|gsm|lte|us|china|mainland|only|\d+(?: or \d+)? ?tb)\b/g;

/** "iPhone14,5" or "Mac15,3". */
export const isIdentifier = (model) => /^(?:iPhone|iPad|iPod|Mac|MacBook|MacBookAir|MacBookPro|MacPro|Macmini|iMac|iMacPro|VirtualMac)\d+,\d+$/i.test(model);

/**
 * Brings the spellings of a name together: "iPad Pro 11-inch (3rd generation)" equals "iPad Pro (11-inch) (3rd gen)".
 * Apple names first generations with and without "1st generation".
 */
export function modelKey(name) {
  return name
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/(\d[a-z]?)\+/g, '$1 plus ')
    .replace(/(\d)\s*-?\s*(?:inch|["\u201d\u2033]|in\b)/g, '$1in')
    .replace(VARIANTS, ' ')
    .replace(/\b1st (?:generation|gen)\b/g, ' ')
    .replace(/\b(\d+)(?:st|nd|rd|th)(?: generation| gen)?\b/g, '$1')
    .replace(/[^a-z0-9. ]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

/** Identifiers in the order in which Apple numbers them. */
export function compareIdentifiers(a, b) {
  const [first, second] = [a, b].map((id) => /(\d+),(\d+)$/.exec(id)?.slice(1).map(Number) ?? [0, 0]);
  return first[0] - second[0] || first[1] - second[1];
}
