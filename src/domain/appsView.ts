// Filters, sorting and options of the apps view.
import type { App } from './apps';
import { parseWords } from './search';
import { countValues, sortItems, type AppSortKey, type Compare, type ViewState } from './view';

type AppFilters = Pick<ViewState, 'publisher' | 'app' | 'several'>;

export function filterApps(apps: readonly App[], { publisher, app: query, several }: AppFilters): App[] {
  // A link can come from a tenant that spells the publisher differently.
  const publishers = new Set(publisher.map((name) => name.toLowerCase()));
  const terms = parseWords(query);
  const matches = (app: App) => {
    const text = [app.name, app.publisher, ...app.versions.map(({ version }) => version)].join('\n').toLowerCase();
    return terms.every(({ value, negate }) => text.includes(value) !== negate);
  };
  return apps.filter((app) => (publishers.size === 0 || publishers.has(app.publisher.toLowerCase())) && (!several || app.versionCount > 1) && (terms.length === 0 || matches(app)));
}

/** Publishers with the number of apps that match the other filters. */
export const publisherOptions = (apps: readonly App[], filters: AppFilters, compare: Compare): [string, number][] =>
  countValues(filterApps(apps, { ...filters, publisher: [] }).map((app) => app.publisher), filters.publisher, 'publisher', compare);

/** Share of all installations that have the newest detected version. */
export const newestShare = ({ newest, newestInstallations, installations }: App): number | null => (newest === null || installations === 0 ? null : newestInstallations / installations);

const SORT_VALUE: Record<AppSortKey, (app: App) => string | number | null> = {
  app: (app) => app.name || null,
  publisher: (app) => app.publisher || null,
  versions: (app) => app.versionCount,
  newest: (app) => app.newest,
  share: newestShare,
  installations: (app) => app.installations,
};

export const sortApps = (apps: readonly App[], { sort, descending }: Pick<ViewState, 'sort' | 'descending'>, compare: Compare): App[] =>
  sortItems(apps, SORT_VALUE[sort as AppSortKey], descending, (app) => app.name, compare);
