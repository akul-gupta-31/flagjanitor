import { connection } from "next/server";
import { param, respond } from "@/server/runtime";

export async function GET(_req: Request, { params }: { params: Promise<{ findingId: string }> }) {
  await connection();
  const { findingId } = await params;
  return respond((svc) => svc.finding(param(findingId)));
}
