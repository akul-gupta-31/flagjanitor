import { connection } from "next/server";
import { respond } from "@/server/runtime";

export async function GET(_req: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  await connection();
  const { proposalId } = await params;
  return respond((svc) => svc.getProposal(proposalId));
}
