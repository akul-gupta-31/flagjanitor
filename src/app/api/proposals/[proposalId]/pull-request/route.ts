import type { CreatePullRequestRequest } from "@/types";
import { readJson, respond } from "@/server/runtime";

// The body carries only {title, body}; files come from the stored approval.
export async function POST(req: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  return respond(async (svc) => svc.createPullRequest(proposalId, (await readJson(req)) as CreatePullRequestRequest));
}
