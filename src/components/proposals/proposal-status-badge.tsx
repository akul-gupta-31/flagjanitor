import { PROPOSAL_STATUS } from "@/lib/utils/labels";
import type { ProposalStatus } from "@/types";
import { Badge } from "@/components/ui/badge";

export function ProposalStatusBadge({ status }: { status: ProposalStatus }) {
  const { label, tone } = PROPOSAL_STATUS[status];
  return (
    <Badge tone={tone}>
      <span className="sr-only">Proposal status: </span>
      {label}
    </Badge>
  );
}
