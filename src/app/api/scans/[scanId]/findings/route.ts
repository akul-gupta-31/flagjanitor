import { connection } from "next/server";
import { respond } from "@/server/runtime";

export async function GET(_req: Request, { params }: { params: Promise<{ scanId: string }> }) {
  await connection();
  const { scanId } = await params;
  return respond((svc) => svc.findings(scanId));
}
