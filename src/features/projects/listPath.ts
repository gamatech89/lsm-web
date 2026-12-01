/**
 * The projects list keeps its filters, sort and page in the URL (?tag=…&health=…).
 * The browser's own Back button restores them; links back to the list from inside a
 * project (the ← arrow, the redirect after deleting) use the list address last seen in
 * this browser tab, so they restore them too instead of opening an unfiltered list.
 */

const KEY = 'lsm-projects-list-search';
let lastSearch = ''; // fallback when sessionStorage is blocked

export function rememberProjectsListSearch(params: URLSearchParams): void {
  const copy = new URLSearchParams(params);
  copy.delete('user_id'); // a one-time deep link, already turned into a filter by the list
  const search = copy.toString() ? `?${copy.toString()}` : '';
  lastSearch = search;
  try {
    sessionStorage.setItem(KEY, search);
  } catch {
    // private mode or blocked storage: the in-memory copy still works in this tab
  }
}

export function projectsListPath(): string {
  let search = lastSearch;
  try {
    search = sessionStorage.getItem(KEY) ?? lastSearch;
  } catch {
    // keep the in-memory copy
  }
  return `/projects${search.startsWith('?') ? search : ''}`;
}
