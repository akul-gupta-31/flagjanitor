import { respond } from "@/server/runtime";

// Person A's backend has no revision endpoint: answered honestly with 501.
export async function POST() {
  return respond((svc) => svc.revision());
}
