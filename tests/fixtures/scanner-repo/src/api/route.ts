import { flags } from "../lib/flags";
import { legacySearch, modernSearch } from "../lib/search";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const useLegacy = await flags.isEnabled("legacy_search_v1");
  return useLegacy ? legacySearch(q) : modernSearch(q);
}

// Similar name, different flag: must NOT be reported as legacy_search_v1.
export const archived = flags.isEnabled("legacy_search_v1_old");
