import { param, respond } from "@/server/runtime";

export async function POST(_req: Request, { params }: { params: Promise<{ findingId: string }> }) {
  const { findingId } = await params;
  return respond((svc) => svc.generateProposal(param(findingId)));
}
