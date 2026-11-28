import type { ProposalDecisionRequest } from "@/types";
import { readJson, respond } from "@/server/runtime";

export async function POST(req: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  return respond(async (svc) => svc.decide(proposalId, (await readJson(req)) as ProposalDecisionRequest));
}
