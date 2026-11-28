import { connection } from "next/server";
import { respond } from "@/server/runtime";

export async function GET() {
  await connection();
  return respond((svc) => svc.latestScan());
}
