import { connection } from "next/server";
import { respond } from "@/server/runtime";

export async function GET() {
  await connection(); // always per request: live backend data, never prerendered
  return respond((svc) => svc.connections());
}
