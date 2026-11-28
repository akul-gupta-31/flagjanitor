import { flags } from "./flags";

// Fallback kept for incidents: legacy_search_v1 routes to the v1 backend.
export async function search(query: string) {
  if (await flags.isEnabled("legacy_search_v1")) {
    return legacySearch(query);
  }
  return modernSearch(query);
}

export function legacySearch(query: string) {
  return fetch(`/v1/search?q=${encodeURIComponent(query)}`);
}

export function modernSearch(query: string) {
  return fetch(`/v2/search?q=${encodeURIComponent(query)}`);
}
