/** DEMO DATA — fictional repository and Flagsmith project. */
import type { ConnectionStatus } from "@/types";

export function mockConnections(connectedAt: string): ConnectionStatus {
  return {
    github: {
      status: "connected",
      repoFullName: "demo-org/storefront-web",
      defaultBranch: "main",
      repoUrl: "https://github.example/demo-org/storefront-web",
      connectedAt,
    },
    flagsmith: {
      status: "connected",
      projectName: "Storefront (demo)",
      environmentName: "Production",
      connectedAt,
    },
  };
}

export const MOCK_REPO = "demo-org/storefront-web";
export const MOCK_REPO_URL = "https://github.example/demo-org/storefront-web";
export const MOCK_ACTOR = "demo-user";
export const SYSTEM_ACTOR = "FlagJanitor";
