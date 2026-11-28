import type { Metadata } from "next";
import { KeyRound, Server } from "lucide-react";
import { apiBaseUrl, apiMode } from "@/lib/api";
import { ConnectionCards } from "@/components/dashboard/connection-cards";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Connections and API configuration. Read-only: connections are managed on the FlagJanitor backend."
      />
      <div className="space-y-5">
        <section aria-labelledby="connections-heading">
          <h2 id="connections-heading" className="mb-3 text-sm font-semibold text-fg">Connections</h2>
          <ConnectionCards />
        </section>

        <Card>
          <CardHeader title="API" description="How this frontend reaches the FlagJanitor backend" />
          <CardBody>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  <Server className="size-3.5" aria-hidden="true" /> Mode
                </dt>
                <dd className="mt-1">
                  {apiMode === "mock" ? (
                    <Badge tone="stale">Demo data (mock)</Badge>
                  ) : (
                    <Badge tone="active">Live backend</Badge>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Backend URL</dt>
                <dd className="mt-1 font-mono text-[13px] break-all text-fg">
                  {apiMode === "live" ? apiBaseUrl || "Not configured" : "Not used in demo mode"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 flex items-start gap-1.5 border-t border-line pt-4 text-xs text-subtle">
              <KeyRound className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              GitHub, Flagsmith and backend credentials live only in server environment variables (Person A&apos;s backend and this dashboard&apos;s server). They are never sent to the browser or stored in it.
            </p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
