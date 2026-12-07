import React from "react";
import { Lock, PlayCircle, PauseCircle } from "lucide-react";
import { NegotiationStage, VendorAccessStatus } from "@/types/portal";

const STAGE_MAP: Record<
  NegotiationStage,
  { label: string; bg: string; text: string; dot: string }
> = {
  NOT_ASSIGNED: {
    label: "Not Assigned",
    bg: "bg-gray-100 border border-gray-300",
    text: "text-drox-graphite",
    dot: "bg-gray-400",
  },
  ASSIGNED: {
    label: "Assigned",
    bg: "bg-blue-50 border border-blue-200",
    text: "text-blue-700",
    dot: "bg-blue-500",
  },
  IN_DISCUSSION: {
    label: "In Discussion",
    bg: "bg-orange-50/90 border border-drox-peach/80",
    text: "text-drox-orange",
    dot: "bg-drox-orange",
  },
  REJECTED: {
    label: "Rejected",
    bg: "bg-red-50/90 border border-red-200",
    text: "text-red-700",
    dot: "bg-red-500",
  },
  APPROVED: {
    label: "Approved",
    bg: "bg-emerald-50/90 border border-emerald-200",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
  },
};

export function StatusBadge({ stage }: { stage: NegotiationStage }) {
  const cfg = STAGE_MAP[stage] || STAGE_MAP.NOT_ASSIGNED;
  return (
    <span
      className={`rounded-full inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold tracking-tight whitespace-nowrap ${cfg.bg} ${cfg.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function VendorAccessBadge({
  status,
}: {
  status: VendorAccessStatus;
}) {
  if (status === "ACTIVE") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <PlayCircle className="w-3 h-3 text-emerald-600" />
        Active
      </span>
    );
  }
  if (status === "PAUSED") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        <PauseCircle className="w-3 h-3 text-amber-600" />
        Paused
      </span>
    );
  }
  return (
    <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-gray-100 text-drox-graphite border border-gray-200">
      <Lock className="w-3 h-3 text-gray-500" />
      Locked
    </span>
  );
}
