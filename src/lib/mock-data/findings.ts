/**
 * DEMO DATA — fictional scan findings for demo-org/storefront-web.
 *
 * Deliberately mixed: likely active, potentially stale and inconclusive.
 * Note `maintenance_mode`: disabled in Flagsmith and rarely evaluated, yet
 * classified as likely active because it is an operational kill switch.
 * Being disabled is never enough on its own to call a flag stale.
 *
 * `symbol`, `context` and `scanCoverage` are PROVISIONAL scanner fields
 * (API_CONTRACT.md questions 26-27), supplied here as demo data.
 * `recommendations_widget` deliberately has no scanCoverage.
 */
import type { FindingDetail } from "@/types";

const DAY = 24 * 60 * 60 * 1000;
const ago = (now: number, days: number) =>
  new Date(now - days * DAY).toISOString();

const COMMON_LIMITATIONS = [
  "Only the default branch (main) was scanned. Open branches may still reference this flag.",
  "Other repositories or services using the same Flagsmith project were not scanned.",
];

export function mockFindingDetails(now: number): FindingDetail[] {
  return [
    {
      id: "fnd_holiday_banner_2025",
      flagKey: "holiday_banner_2025",
      status: "potentially_stale",
      confidence: "high",
      referenceCount: 3,
      cleanupRisk: "low",
      rationale:
        "The flag has been enabled for 100% of users in Production for over 300 days with no changes, its name refers to a past event, and every code reference is a simple on/off check around a single component. Together these suggest the flag has served its purpose, but a developer should confirm the banner is no longer wanted.",
      evidenceSummary:
        "3 direct references in 2 files. Fully enabled with no segment overrides or changes for 312 days.",
      signals: [
        {
          label: "Unchanged for 312 days",
          detail: "No value, segment or targeting changes since 2026-01-19.",
          pointsTo: "stale",
          weight: "strong",
        },
        {
          label: "Name references a past event",
          detail: "Key contains '2025'; the campaign it refers to has ended.",
          pointsTo: "stale",
          weight: "weak",
        },
        {
          label: "Simple boolean usage",
          detail: "All references are plain isEnabled() checks with no variants.",
          pointsTo: "neutral",
          weight: "weak",
        },
      ],
      references: [
        {
          path: "src/components/layout/SiteHeader.tsx",
          line: 18,
          snippet: `const showHolidayBanner = flags.isEnabled("holiday_banner_2025");`,
          kind: "direct",
          symbol: "SiteHeader",
          context: "call",
        },
        {
          path: "src/components/layout/SiteHeader.tsx",
          line: 41,
          snippet: `{showHolidayBanner && <HolidayBanner />}`,
          kind: "direct",
          symbol: "SiteHeader",
          context: "condition",
        },
        {
          path: "src/components/banners/HolidayBanner.tsx",
          line: 7,
          snippet: `// Rendered only when holiday_banner_2025 is enabled`,
          kind: "direct",
          symbol: null,
          context: "comment",
        },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.02),
        createdAt: ago(now, 372),
        description: "Seasonal homepage banner for the 2025 holiday campaign.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_legacy_search_v1",
      flagKey: "legacy_search_v1",
      status: "potentially_stale",
      confidence: "medium",
      referenceCount: 9,
      cleanupRisk: "high",
      rationale:
        "The flag is disabled in Production and the code paths it guards call a search endpoint that the newer search implementation replaced. However, it is still referenced in 9 places including an API route, so removing it touches request handling. Confidence is medium because a disabled flag can also be a deliberate fallback.",
      evidenceSummary:
        "9 direct references across 4 files, including a server route. Disabled in Production for 147 days.",
      signals: [
        {
          label: "Disabled in Production",
          detail: "Off for all users for 147 days. Disabled alone does not prove the flag is unused.",
          pointsTo: "stale",
          weight: "weak",
        },
        {
          label: "Guards a superseded code path",
          detail: "Both branches exist; the 'on' branch calls /v1/search, which new code no longer uses.",
          pointsTo: "stale",
          weight: "strong",
        },
        {
          label: "Referenced in a server route",
          detail: "src/app/api/search/route.ts branches on this flag, so removal affects request handling.",
          pointsTo: "neutral",
          weight: "strong",
        },
      ],
      references: [
        { path: "src/app/api/search/route.ts", line: 12, snippet: `if (await flags.isEnabled("legacy_search_v1")) {`, kind: "direct", symbol: "GET", context: "condition" },
        { path: "src/app/api/search/route.ts", line: 13, snippet: `  return legacySearch(query);`, kind: "direct", symbol: "GET", context: "call" },
        { path: "src/lib/search/index.ts", line: 4, snippet: `import { legacySearch } from "./legacy";`, kind: "direct", symbol: null, context: "import" },
        { path: "src/lib/search/index.ts", line: 22, snippet: `const useLegacy = flags.isEnabled("legacy_search_v1");`, kind: "direct", symbol: "search", context: "call" },
        { path: "src/lib/search/index.ts", line: 23, snippet: `return useLegacy ? legacySearch(q) : vectorSearch(q);`, kind: "direct", symbol: "search", context: "condition" },
        { path: "src/components/search/SearchBox.tsx", line: 30, snippet: `const legacy = useFlag("legacy_search_v1");`, kind: "direct", symbol: "SearchBox", context: "call" },
        { path: "src/components/search/SearchBox.tsx", line: 31, snippet: `const placeholder = legacy ? "Search" : "Search products, brands…";`, kind: "direct", symbol: "SearchBox", context: "condition" },
        { path: "src/lib/search/legacy.ts", line: 1, snippet: `// Used only while legacy_search_v1 is enabled`, kind: "direct", symbol: null, context: "comment" },
        { path: "src/lib/search/legacy.ts", line: 9, snippet: `export async function legacySearch(q: string) {`, kind: "direct", symbol: "legacySearch", context: "other" },
      ],
      flagsmith: {
        enabled: false,
        lastEvaluatedAt: ago(now, 0.1),
        createdAt: ago(now, 540),
        description: "Fallback to the v1 search backend.",
      },
      limitations: [
        ...COMMON_LIMITATIONS,
        "The scanner cannot tell whether operators rely on this flag as a manual fallback during incidents.",
      ],
      scanCoverage: { complete: false, skippedPaths: ["src/generated/", "vendor/"], unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_promo_free_shipping_q3",
      flagKey: "promo_free_shipping_q3",
      status: "potentially_stale",
      confidence: "high",
      referenceCount: 2,
      cleanupRisk: "low",
      rationale:
        "The flag was turned off at the end of the Q3 promotion and has not changed since. It is referenced in one pricing helper and its test. The guarded code applies a discount that is no longer offered.",
      evidenceSummary:
        "2 direct references in 2 files. Disabled 58 days ago when the promotion ended; no changes since.",
      signals: [
        {
          label: "Promotion window has ended",
          detail: "Flag description states the promotion ran Jul–Sep 2026.",
          pointsTo: "stale",
          weight: "strong",
        },
        {
          label: "Disabled in Production",
          detail: "Off for all users for 58 days. On its own this would not be enough.",
          pointsTo: "stale",
          weight: "weak",
        },
      ],
      references: [
        { path: "src/lib/pricing/shipping.ts", line: 15, snippet: `if (flags.isEnabled("promo_free_shipping_q3")) return 0;`, kind: "direct", symbol: "shippingCost", context: "condition" },
        { path: "src/lib/pricing/shipping.test.ts", line: 28, snippet: `mockFlag("promo_free_shipping_q3", true);`, kind: "direct", symbol: "shippingCost › is free while the Q3 promotion is enabled", context: "test" },
      ],
      flagsmith: {
        enabled: false,
        lastEvaluatedAt: ago(now, 0.05),
        createdAt: ago(now, 150),
        description: "Free shipping promotion, Jul–Sep 2026.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_onboarding_tooltips_v2",
      flagKey: "onboarding_tooltips_v2",
      status: "potentially_stale",
      confidence: "medium",
      referenceCount: 4,
      cleanupRisk: "medium",
      rationale:
        "Rolled out to 100% of users 95 days ago with no changes since. The 'off' branch still renders the old tooltip component. Medium confidence because the team may still want a quick rollback path.",
      evidenceSummary:
        "4 direct references in 3 files. Enabled for 100% of users for 95 days.",
      signals: [
        {
          label: "Fully rolled out",
          detail: "100% rollout reached 95 days ago; no segment overrides.",
          pointsTo: "stale",
          weight: "strong",
        },
        {
          label: "Old branch still present",
          detail: "LegacyTooltips component is still imported in the 'off' branch.",
          pointsTo: "neutral",
          weight: "weak",
        },
      ],
      references: [
        { path: "src/features/onboarding/Tour.tsx", line: 11, snippet: `const v2 = useFlag("onboarding_tooltips_v2");`, kind: "direct", symbol: "Tour", context: "call" },
        { path: "src/features/onboarding/Tour.tsx", line: 34, snippet: `return v2 ? <TooltipsV2 steps={steps} /> : <LegacyTooltips />;`, kind: "direct", symbol: "Tour", context: "condition" },
        { path: "src/features/onboarding/steps.ts", line: 3, snippet: `// Step copy for onboarding_tooltips_v2`, kind: "direct", symbol: null, context: "comment" },
        { path: "src/features/onboarding/Tour.test.tsx", line: 19, snippet: `mockFlag("onboarding_tooltips_v2", false);`, kind: "direct", symbol: "Tour › renders legacy tooltips when disabled", context: "test" },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.01),
        createdAt: ago(now, 180),
        description: "New onboarding tooltip tour.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_experiment_pricing_ab",
      flagKey: "experiment_pricing_ab",
      status: "inconclusive",
      confidence: "low",
      referenceCount: 2,
      cleanupRisk: "medium",
      rationale:
        "The flag key is never used as a literal. It is built at runtime from a template string (`experiment_${name}_ab`), so the scanner cannot confirm which code paths depend on it. Flagsmith still reports evaluations. FlagJanitor does not recommend cleanup until a developer confirms how it is used.",
      evidenceSummary:
        "2 possible dynamic references. Evaluated within the last hour. Key is constructed at runtime.",
      signals: [
        {
          label: "Dynamic key construction",
          detail: "Referenced via a template string; static analysis cannot resolve the exact key.",
          pointsTo: "neutral",
          weight: "strong",
        },
        {
          label: "Recent evaluations",
          detail: "Evaluated 40 minutes ago, so something still requests this flag.",
          pointsTo: "active",
          weight: "strong",
        },
      ],
      references: [
        { path: "src/lib/experiments/index.ts", line: 8, snippet: "const key = `experiment_${name}_ab`;", kind: "dynamic", symbol: "getExperimentVariant", context: "other" },
        { path: "src/lib/experiments/index.ts", line: 9, snippet: `return flags.getValue(key);`, kind: "dynamic", symbol: "getExperimentVariant", context: "call" },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.03),
        createdAt: ago(now, 64),
        description: null,
      },
      limitations: [
        ...COMMON_LIMITATIONS,
        "Dynamically constructed flag keys cannot be resolved by static analysis.",
      ],
      scanCoverage: { complete: false, unresolvedReferences: 2, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_beta_reviews_api",
      flagKey: "beta_reviews_api",
      status: "inconclusive",
      confidence: "low",
      referenceCount: 0,
      cleanupRisk: "low",
      rationale:
        "No references were found in this repository, but Flagsmith shows evaluations in the past week. The flag is most likely used by a different service sharing this Flagsmith project. Missing references in one repository are not proof the flag is unused.",
      evidenceSummary:
        "0 references in this repository. Evaluated 3 days ago, so it is likely used elsewhere.",
      signals: [
        {
          label: "No references in this repository",
          detail: "No literal or dynamic matches on the main branch.",
          pointsTo: "stale",
          weight: "weak",
        },
        {
          label: "Evaluated 3 days ago",
          detail: "Some client or service is still requesting this flag.",
          pointsTo: "active",
          weight: "strong",
        },
      ],
      references: [],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 3),
        createdAt: ago(now, 210),
        description: "Enable the new reviews API for mobile clients.",
      },
      limitations: [
        ...COMMON_LIMITATIONS,
        "Mobile apps and backend services were not scanned.",
      ],
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_maintenance_mode",
      flagKey: "maintenance_mode",
      status: "likely_active",
      confidence: "high",
      referenceCount: 5,
      cleanupRisk: "high",
      rationale:
        "Although disabled and rarely evaluated as 'on', this flag is an operational kill switch referenced in middleware and the status page. Kill switches are expected to be off most of the time. Being disabled does not indicate the flag is stale.",
      evidenceSummary:
        "5 direct references in 3 files including request middleware. Disabled by design.",
      signals: [
        {
          label: "Used in request middleware",
          detail: "src/middleware.ts short-circuits all requests when enabled.",
          pointsTo: "active",
          weight: "strong",
        },
        {
          label: "Disabled in Production",
          detail: "Expected for a kill switch, so this is not treated as evidence of staleness.",
          pointsTo: "neutral",
          weight: "weak",
        },
      ],
      references: [
        { path: "src/middleware.ts", line: 9, snippet: `if (await flags.isEnabled("maintenance_mode")) {`, kind: "direct", symbol: "middleware", context: "condition" },
        { path: "src/middleware.ts", line: 10, snippet: `  return NextResponse.rewrite(new URL("/maintenance", req.url));`, kind: "direct", symbol: "middleware", context: "call" },
        { path: "src/app/maintenance/page.tsx", line: 4, snippet: `// Shown while maintenance_mode is enabled`, kind: "direct", symbol: null, context: "comment" },
        { path: "src/app/status/page.tsx", line: 17, snippet: `const maintenance = await flags.isEnabled("maintenance_mode");`, kind: "direct", symbol: "StatusPage", context: "call" },
        { path: "src/app/status/page.tsx", line: 18, snippet: `const label = maintenance ? "Under maintenance" : "Operational";`, kind: "direct", symbol: "StatusPage", context: "condition" },
      ],
      flagsmith: {
        enabled: false,
        lastEvaluatedAt: ago(now, 0.001),
        createdAt: ago(now, 800),
        description: "Global kill switch: routes all traffic to the maintenance page.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_new_checkout_flow",
      flagKey: "new_checkout_flow",
      status: "likely_active",
      confidence: "high",
      referenceCount: 14,
      cleanupRisk: "high",
      rationale:
        "Currently rolled out to 40% of users with segment overrides changed 6 days ago. This is an in-progress rollout.",
      evidenceSummary:
        "14 references in 6 files. Partial rollout (40%) with recent targeting changes.",
      signals: [
        {
          label: "Partial rollout in progress",
          detail: "40% of users; percentage changed 6 days ago.",
          pointsTo: "active",
          weight: "strong",
        },
        {
          label: "Recent segment changes",
          detail: "Segment 'internal-staff' override edited 6 days ago.",
          pointsTo: "active",
          weight: "strong",
        },
      ],
      references: [
        { path: "src/features/checkout/CheckoutPage.tsx", line: 22, snippet: `const newFlow = useFlag("new_checkout_flow");`, kind: "direct", symbol: "CheckoutPage", context: "call" },
        { path: "src/features/checkout/CheckoutPage.tsx", line: 48, snippet: `return newFlow ? <CheckoutV2 /> : <CheckoutV1 />;`, kind: "direct", symbol: "CheckoutPage", context: "condition" },
        { path: "src/app/api/checkout/route.ts", line: 15, snippet: `const v2 = await flags.isEnabled("new_checkout_flow", user);`, kind: "direct", symbol: "POST", context: "call" },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.0005),
        createdAt: ago(now, 45),
        description: "Redesigned multi-step checkout.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production", "Staging"] },
      latestProposalId: null,
    },
    {
      id: "fnd_dark_mode",
      flagKey: "dark_mode",
      status: "likely_active",
      confidence: "high",
      referenceCount: 22,
      cleanupRisk: "high",
      rationale:
        "Enabled per user via a 'beta-testers' segment and changed 2 days ago. Widely referenced across the UI.",
      evidenceSummary:
        "22 references in 11 files. Segment-targeted; changed 2 days ago.",
      signals: [
        {
          label: "Segment targeting active",
          detail: "Enabled for the 'beta-testers' segment only.",
          pointsTo: "active",
          weight: "strong",
        },
      ],
      references: [
        { path: "src/app/layout.tsx", line: 31, snippet: `const dark = await flags.isEnabled("dark_mode", user);`, kind: "direct", symbol: "RootLayout", context: "call" },
        { path: "src/components/theme/ThemeToggle.tsx", line: 9, snippet: `const enabled = useFlag("dark_mode");`, kind: "direct", symbol: "ThemeToggle", context: "call" },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.0002),
        createdAt: ago(now, 120),
        description: "Dark theme beta.",
      },
      limitations: COMMON_LIMITATIONS,
      scanCoverage: { complete: true, unresolvedReferences: 0, evaluationWindowDays: 30, environmentsChecked: ["Production"] },
      latestProposalId: null,
    },
    {
      id: "fnd_recommendations_widget",
      flagKey: "recommendations_widget",
      status: "likely_active",
      confidence: "medium",
      referenceCount: 6,
      cleanupRisk: "medium",
      rationale:
        "Enabled at 100%, but it is also a multivariate flag whose value selects the recommendation model. The value was changed 12 days ago, so the flag is being used as configuration, not only as a rollout switch.",
      evidenceSummary:
        "6 references in 3 files. Multivariate value changed 12 days ago.",
      signals: [
        {
          label: "Multivariate value in use",
          detail: "Code reads getValue() to select the model ('collab-v3').",
          pointsTo: "active",
          weight: "strong",
        },
        {
          label: "Enabled at 100%",
          detail: "Full rollouts can be stale, but this flag also carries configuration.",
          pointsTo: "neutral",
          weight: "weak",
        },
      ],
      references: [
        { path: "src/features/recs/Widget.tsx", line: 14, snippet: `const model = flags.getValue("recommendations_widget");`, kind: "direct", symbol: "RecommendationsWidget", context: "call" },
        { path: "src/lib/recs/client.ts", line: 6, snippet: `const model = await flags.getValue("recommendations_widget");`, kind: "direct", symbol: "fetchRecommendations", context: "call" },
      ],
      flagsmith: {
        enabled: true,
        lastEvaluatedAt: ago(now, 0.001),
        createdAt: ago(now, 300),
        description: "Product recommendations widget; value = model name.",
      },
      limitations: COMMON_LIMITATIONS,
      latestProposalId: null,
    },
  ];
}
