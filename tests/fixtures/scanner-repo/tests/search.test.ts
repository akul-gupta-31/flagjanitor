import { search } from "../src/lib/search";

test("uses the legacy backend when legacy_search_v1 is on", async () => {
  mockFlag("legacy_search_v1", true);
  await search("shoes");
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/v1/search"));
});

declare function mockFlag(key: string, on: boolean): void;
