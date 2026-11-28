/**
 * DEMO DATA — fictional cleanup proposals with unified diffs.
 * Nothing here is ever applied to a real repository.
 */
import type { ProposedFileChange } from "@/types";

export interface MockProposalTemplate {
  summary: string;
  files: ProposedFileChange[];
  suggestedPrTitle: string;
  suggestedPrBody: string;
}

export const mockProposalTemplates: Record<string, MockProposalTemplate> = {
  fnd_holiday_banner_2025: {
    summary:
      "Remove the holiday_banner_2025 check and the HolidayBanner component. Note: the flag is currently enabled, so this change removes a banner users see today. Confirm the campaign has ended and the banner is no longer wanted before approving.",
    suggestedPrTitle: "chore(flags): remove holiday_banner_2025",
    suggestedPrBody: [
      "## Summary",
      "Removes the `holiday_banner_2025` feature flag and the seasonal `HolidayBanner` component.",
      "",
      "## Evidence",
      "- Flag unchanged in Flagsmith for 312 days",
      "- 3 direct references in 2 files",
      "",
      "## Notes",
      "- **Behaviour change:** the flag is currently enabled, so the banner will no longer be shown.",
      "- The flag itself has **not** been archived in Flagsmith. Do that manually after this PR is merged and deployed.",
      "",
      "_Proposed by FlagJanitor and reviewed by a developer before opening._",
    ].join("\n"),
    files: [
      {
        path: "src/components/layout/SiteHeader.tsx",
        changeType: "modified",
        explanation:
          "Removes the flag lookup and the conditional render of the banner.",
        diff: `@@ -3,7 +3,6 @@
 import { Logo } from "./Logo";
 import { NavLinks } from "./NavLinks";
-import { HolidayBanner } from "../banners/HolidayBanner";
 import { useFlags } from "@/lib/flags";

 export function SiteHeader() {
@@ -15,9 +14,6 @@ export function SiteHeader() {
   const flags = useFlags();
   const cartCount = useCartCount();

-  const showHolidayBanner = flags.isEnabled("holiday_banner_2025");
-
   return (
     <header className="site-header">
@@ -38,8 +34,6 @@ export function SiteHeader() {
         <CartButton count={cartCount} />
       </div>
-
-      {showHolidayBanner && <HolidayBanner />}
     </header>
   );
 }`,
      },
      {
        path: "src/components/banners/HolidayBanner.tsx",
        changeType: "deleted",
        explanation:
          "The component is only rendered behind this flag and has no other imports.",
        diff: `@@ -1,14 +0,0 @@
-import styles from "./HolidayBanner.module.css";
-
-/**
- * Seasonal banner for the 2025 holiday campaign.
- */
-// Rendered only when holiday_banner_2025 is enabled
-export function HolidayBanner() {
-  return (
-    <div className={styles.banner} role="note">
-      Holiday sale: up to 30% off. Ends Jan 2.
-    </div>
-  );
-}
-`,
      },
    ],
  },

  fnd_promo_free_shipping_q3: {
    summary:
      "Remove the expired free-shipping promotion branch from the shipping calculator and its test. The flag is currently disabled, so removing the branch keeps today's behaviour.",
    suggestedPrTitle: "chore(flags): remove promo_free_shipping_q3",
    suggestedPrBody: [
      "## Summary",
      "Removes the `promo_free_shipping_q3` flag check. The flag is disabled, so shipping prices are unchanged.",
      "",
      "## Evidence",
      "- Promotion ended (Jul–Sep 2026)",
      "- Disabled for 58 days with no changes",
      "",
      "_Proposed by FlagJanitor and reviewed by a developer before opening._",
    ].join("\n"),
    files: [
      {
        path: "src/lib/pricing/shipping.ts",
        changeType: "modified",
        explanation:
          "Drops the early return that made shipping free while the promotion was on. The flag is off today, so behaviour does not change.",
        diff: `@@ -10,10 +10,6 @@ export function shippingCost(cart: Cart): number {
   if (cart.items.length === 0) return 0;

-  // Q3 promotion: free shipping for everyone
-  if (flags.isEnabled("promo_free_shipping_q3")) return 0;
-
   if (cart.subtotal >= FREE_SHIPPING_THRESHOLD) return 0;
   return BASE_RATE + cart.weightKg * PER_KG;
 }`,
      },
      {
        path: "src/lib/pricing/shipping.test.ts",
        changeType: "modified",
        explanation: "Removes the test case for the expired promotion.",
        // Demonstrates the contract's alternative format: full before/after
        // contents instead of a unified diff (the UI diffs them line by line).
        before: `import { describe, expect, it } from "vitest";
import { mockFlag } from "@/test/flags";
import { shippingCost } from "./shipping";
import { cartOver, emptyCart, smallCart } from "./fixtures";

describe("shippingCost", () => {
  it("is free for an empty cart", () => {
    expect(shippingCost(emptyCart())).toBe(0);
  });

  it("is free above the threshold", () => {
    expect(shippingCost(cartOver(100))).toBe(0);
  });

  it("is free while the Q3 promotion is enabled", () => {
    mockFlag("promo_free_shipping_q3", true);
    expect(shippingCost(smallCart())).toBe(0);
  });
});
`,
        after: `import { describe, expect, it } from "vitest";
import { shippingCost } from "./shipping";
import { cartOver, emptyCart } from "./fixtures";

describe("shippingCost", () => {
  it("is free for an empty cart", () => {
    expect(shippingCost(emptyCart())).toBe(0);
  });

  it("is free above the threshold", () => {
    expect(shippingCost(cartOver(100))).toBe(0);
  });
});
`,
      },
    ],
  },

  fnd_legacy_search_v1: {
    summary:
      "Remove the legacy v1 search path and keep the current vector search. This touches a server route, so cleanup risk is high. Review the route change carefully and confirm no one relies on this flag as an incident fallback.",
    suggestedPrTitle: "chore(flags): remove legacy_search_v1 fallback",
    suggestedPrBody: [
      "## Summary",
      "Removes the `legacy_search_v1` flag and the v1 search implementation. Search now always uses vector search, which is current behaviour while the flag is disabled.",
      "",
      "## Risk",
      "- **High**: modifies `src/app/api/search/route.ts`",
      "- Confirm with on-call that this flag is not used as a manual fallback",
      "",
      "_Proposed by FlagJanitor and reviewed by a developer before opening._",
    ].join("\n"),
    files: [
      {
        path: "src/app/api/search/route.ts",
        changeType: "modified",
        explanation:
          "Removes the branch that returned v1 results when the flag was on.",
        diff: `@@ -1,8 +1,6 @@
 import { NextRequest } from "next/server";
-import { flags } from "@/lib/flags";
-import { legacySearch, vectorSearch } from "@/lib/search";
+import { vectorSearch } from "@/lib/search";

 export async function GET(req: NextRequest) {
   const query = req.nextUrl.searchParams.get("q") ?? "";
@@ -10,9 +8,5 @@ export async function GET(req: NextRequest) {
   if (!query) return Response.json({ results: [] });

-  if (await flags.isEnabled("legacy_search_v1")) {
-    return legacySearch(query);
-  }
-
   return Response.json({ results: await vectorSearch(query) });
 }`,
      },
      {
        path: "src/lib/search/index.ts",
        changeType: "modified",
        explanation: "Always uses vector search and stops exporting legacySearch.",
        diff: `@@ -1,25 +1,17 @@
 import { flags } from "@/lib/flags";
-import { legacySearch } from "./legacy";
 import { vectorSearch } from "./vector";

-export { legacySearch, vectorSearch };
+export { vectorSearch };

 export async function search(q: string) {
-  const useLegacy = flags.isEnabled("legacy_search_v1");
-  return useLegacy ? legacySearch(q) : vectorSearch(q);
+  return vectorSearch(q);
 }`,
      },
      {
        path: "src/components/search/SearchBox.tsx",
        changeType: "modified",
        explanation: "Keeps the current placeholder text and removes the flag hook.",
        diff: `@@ -27,8 +27,7 @@ export function SearchBox() {
   const [value, setValue] = useState("");
-  const legacy = useFlag("legacy_search_v1");
-  const placeholder = legacy ? "Search" : "Search products, brands…";
+  const placeholder = "Search products, brands…";

   return (
     <input`,
      },
      {
        path: "src/lib/search/legacy.ts",
        changeType: "deleted",
        explanation: "The v1 search client is only used behind this flag.",
        diff: `@@ -1,12 +0,0 @@
-// Used only while legacy_search_v1 is enabled
-import { http } from "@/lib/http";
-
-type LegacyHit = { id: string; title: string };
-
-/**
- * Calls the deprecated /v1/search endpoint.
- */
-export async function legacySearch(q: string) {
-  const res = await http.get<LegacyHit[]>("/v1/search", { q });
-  return Response.json({ results: res });
-}`,
      },
    ],
  },
};
