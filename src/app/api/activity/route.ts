import { respond } from "@/server/runtime";

export async function GET(req: Request) {
  const url = new URL(req.url); // request data: always per request
  const limit = Number(url.searchParams.get("limit") ?? "50");
  const before = url.searchParams.get("before") ?? undefined;
  return respond((svc) => svc.activity({ limit: Number.isFinite(limit) ? limit : 50, before }));
}
