/** DEMO DATA — seed activity history for the fictional project. */
import type { ActivityEvent } from "@/types";
import { MOCK_ACTOR, MOCK_REPO, SYSTEM_ACTOR } from "./connections";

const HOUR = 60 * 60 * 1000;

export function mockSeedActivity(
  now: number,
  previousScanId: string,
): ActivityEvent[] {
  const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR).toISOString();
  // Newest first.
  return [
    {
      id: "evt_seed_5",
      type: "findings_generated",
      message: "10 flags analysed: 4 likely active, 4 potentially stale, 2 inconclusive.",
      actor: SYSTEM_ACTOR,
      createdAt: at(26),
      meta: { scanId: previousScanId },
    },
    {
      id: "evt_seed_4",
      type: "scan_completed",
      message: `Scan of ${MOCK_REPO}@main completed.`,
      actor: SYSTEM_ACTOR,
      createdAt: at(26),
      meta: { scanId: previousScanId },
    },
    {
      id: "evt_seed_3",
      type: "scan_started",
      message: `Scan of ${MOCK_REPO}@main started.`,
      actor: MOCK_ACTOR,
      // 9 seconds before completion, matching the seed scan record in mock-client.
      createdAt: new Date(now - 26 * HOUR - 9_000).toISOString(),
      meta: { scanId: previousScanId },
    },
    {
      id: "evt_seed_2",
      type: "flagsmith_connected",
      message: "Flagsmith project “Storefront (demo)” connected (Production environment).",
      actor: MOCK_ACTOR,
      createdAt: at(27),
    },
    {
      id: "evt_seed_1",
      type: "repo_connected",
      message: `GitHub repository ${MOCK_REPO} connected.`,
      actor: MOCK_ACTOR,
      createdAt: at(27.1),
    },
  ];
}
