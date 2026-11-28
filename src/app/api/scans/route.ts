import { respond } from "@/server/runtime";

export async function POST() {
  return respond((svc) => svc.startScan(), 201);
}
