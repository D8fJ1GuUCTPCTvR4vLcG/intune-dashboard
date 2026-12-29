// Parses Microsoft's Windows release information pages into a compact catalog.
// Throws when the page structure changes, so a broken parse never replaces good data.
const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

const tables = (html) =>
  [...html.matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table>/g)].map((match) => ({
    index: match.index,
    id: /id="([^"]+)"/.exec(match[1])?.[1] ?? '',
    rows: [...match[2].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) =>
      [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1])),
    ),
  }));

const isoDate = (value) => /\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? null;

/** "End of updates" means support is over; a date is the last supported day. */
const supportEnd = (value) => isoDate(value) ?? (/end of/i.test(value) ? 'ended' : null);

function release(updateType, date, build, kb, hotpatch) {
  const revision = /^(\d{5})\.(\d+)$/.exec(build);
  const released = isoDate(date);
  if (!revision || !released) return null;
  const label = /(\d{4})[-.](\d{2})\s*([A-Z]+)?/.exec(updateType);
  return {
    revision: Number(revision[2]),
    kb: /KB\d{6,8}/.exec(kb)?.[0] ?? null,
    date: released,
    month: label ? `${label[1]}-${label[2]}` : released.slice(0, 7),
    type: label?.[3] ?? null,
    ...(hotpatch ? { hotpatch: true } : {}),
  };
}

export function parseReleasePage(html, product) {
  const all = tables(html);
  const servicing = new Map();
  const longTerm = new Map();
  for (const { rows } of all) {
    const header = rows[0] ?? [];
    const buildColumn = header.findIndex((cell) => /^Latest build$/i.test(cell));
    if (buildColumn < 0) continue;
    const isLongTerm = header.some((cell) => /Mainstream support end/i.test(cell));
    for (const row of rows.slice(1)) {
      const build = Number(/^(\d{5})\./.exec(row[buildColumn] ?? '')?.[1]);
      if (!build) continue;
      const first = supportEnd(row[3] ?? '');
      const second = supportEnd(row[4] ?? '');
      if (!isLongTerm) servicing.set(build, [first, second]);
      // After mainstream support, LTSC stays in extended support unless that is limited to IoT.
      else longTerm.set(build, [first === 'ended' && !/IoT/i.test(row[4] ?? '') ? second : first, second]);
    }
  }

  const versions = [];
  for (const match of html.matchAll(/<strong>\s*Version ([^<(]+?)(?:\s*\(RTM\))?\s*\(OS build (\d{5})\)/g)) {
    const history = all.find((table) => table.index > match.index);
    if (!history || !history.id.startsWith('historyTable')) continue;
    const build = Number(match[2]);
    const releases = history.rows
      .slice(1)
      .map((row) => release(row[1] ?? '', row[2] ?? '', row[3] ?? '', row[4] ?? '', false))
      .filter((item) => item !== null);
    const known = new Set(releases.map((item) => item.revision));
    for (const table of all.filter((item) => item.id.startsWith('HotpatchCalendar'))) {
      for (const row of table.rows.slice(1)) {
        const item = (row[4] ?? '').startsWith(`${build}.`)
          ? release(row[1] ?? '', row[3] ?? '', row[4] ?? '', row[5] ?? '', true)
          : null;
        // Quarterly baselines are listed in both tables; the release history wins.
        if (item && !known.has(item.revision)) {
          known.add(item.revision);
          releases.push(item);
        }
      }
    }
    if (releases.length === 0) throw new Error(`${product} ${match[1]}: no releases found`);
    releases.sort((a, b) => b.revision - a.revision);
    const [consumer, enterprise] = servicing.get(build) ?? ['ended', 'ended'];
    const [ltsc, iotLtsc] = longTerm.get(build) ?? [null, null];
    versions.push({
      product,
      version: match[1].trim(),
      build,
      support: { consumer, enterprise, ltsc, iotLtsc: iotLtsc ?? ltsc },
      releases,
    });
  }
  if (versions.length === 0) throw new Error(`${product}: no versions found`);
  if (servicing.size === 0) throw new Error(`${product}: no servicing table found`);
  return versions;
}
