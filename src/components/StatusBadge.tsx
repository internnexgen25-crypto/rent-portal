import React from "react";
import {
  Lock,
  PlayCircle,
  PauseCircle,
  RefreshCw,
  TrendingDown,
  FileCheck2,
  Clock,
} from "lucide-react";
import {
  AgreementStatus,
  BillStatus,
  CaseTrack,
  NegotiationStage,
  VendorAccessStatus,
} from "@/types/portal";
import { BILLING_STATUS_LABELS, DOCUMENT_STATUS_LABELS } from "@/lib/constants";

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

const CLIENT_THREE_STAGE_MAP: Record<
  NegotiationStage,
  { label: string; bg: string; text: string; dot: string }
> = {
  NOT_ASSIGNED: {
    label: "Under Discussion",
    bg: "bg-amber-50 border border-amber-200",
    text: "text-amber-800",
    dot: "bg-amber-500",
  },
  ASSIGNED: {
    label: "Under Discussion",
    bg: "bg-amber-50 border border-amber-200",
    text: "text-amber-800",
    dot: "bg-amber-500",
  },
  IN_DISCUSSION: {
    label: "Under Discussion",
    bg: "bg-amber-50 border border-amber-200",
    text: "text-amber-800",
    dot: "bg-amber-500",
  },
  REJECTED: {
    label: "Rejected",
    bg: "bg-red-50 border border-red-200",
    text: "text-red-700",
    dot: "bg-red-500",
  },
  APPROVED: {
    label: "Approved",
    bg: "bg-emerald-50 border border-emerald-200",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
  },
};

export function StatusBadge({
  stage,
  clientMode = false,
}: {
  stage: NegotiationStage;
  clientMode?: boolean;
}) {
  const map = clientMode ? CLIENT_THREE_STAGE_MAP : STAGE_MAP;
  const cfg = map[stage] || map.NOT_ASSIGNED;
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

export function getCaseTrackTheme(track: CaseTrack) {
  if (track === "LEASE_RENEWAL") {
    return {
      label: "Lease Renewal",
      shortLabel: "Renewal",
      hex: "#2563EB",
      softHex: "#EFF6FF",
      borderClass: "border-l-4 border-l-[#2563EB]",
      pillClass: "bg-[#EFF6FF] text-[#1D4ED8] border border-[#93C5FD]",
      iconClass: "text-[#2563EB]",
      flowHint: "Expiry Review → Escalation Terms → Renewal Agreement",
    };
  }
  return {
    label: "Rent Negotiation",
    shortLabel: "Rent Cut",
    hex: "#FF5800",
    softHex: "#FFF3ED",
    borderClass: "border-l-4 border-l-[#FF5800]",
    pillClass: "bg-[#FFF3ED] text-[#C2410C] border border-[#FFAC80]",
    iconClass: "text-[#FF5800]",
    flowHint: "Cost Reduction → Landlord Call → Rent Addendum",
  };
}

export function CaseTrackBadge({
  track,
  daysToExpiry,
}: {
  track: CaseTrack;
  daysToExpiry?: number | null;
}) {
  const theme = getCaseTrackTheme(track);
  if (track === "LEASE_RENEWAL") {
    const expiryHint =
      typeof daysToExpiry === "number"
        ? daysToExpiry <= 0
          ? " • Expired"
          : ` • ${daysToExpiry}d left`
        : "";
    return (
      <span
        className={`rounded-full inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${theme.pillClass}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
        <RefreshCw className="w-2.5 h-2.5 text-[#2563EB]" />
        Lease Renewal{expiryHint}
      </span>
    );
  }
  return (
    <span
      className={`rounded-full inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${theme.pillClass}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#FF5800]" />
      <TrendingDown className="w-2.5 h-2.5 text-[#FF5800]" />
      Rent Negotiation
    </span>
  );
}

export function AgreementStatusBadge({ status }: { status: AgreementStatus }) {
  const label = DOCUMENT_STATUS_LABELS[status] || status.replace(/_/g, " ");
  if (status === "EXECUTED" || status === "APPROVED_SENT") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
        <FileCheck2 className="w-3 h-3 text-emerald-700" />
        {label}
      </span>
    );
  }
  if (status === "CLIENT_APPROVED" || status === "FINAL_DOCUMENT_CREATED") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <FileCheck2 className="w-3 h-3 text-emerald-600" />
        {label}
      </span>
    );
  }
  if (
    status === "SENT_TO_CLIENT" ||
    status === "UNDER_CLIENT_REVIEW" ||
    status === "PENDING_EXECUTION"
  ) {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
        <Clock className="w-3 h-3 text-blue-600" />
        {label}
      </span>
    );
  }
  if (status === "REVISION_REQUESTED") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
        <Clock className="w-3 h-3 text-red-600" />
        {label}
      </span>
    );
  }
  if (
    status === "DRAFT_CREATED" ||
    status === "PENDING_ADMIN" ||
    status === "DRAFT_PENDING"
  ) {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
        <Clock className="w-3 h-3 text-amber-600" />
        {label}
      </span>
    );
  }
  return null;
}

export function BillingStatusBadge({ status }: { status: BillStatus }) {
  const label = BILLING_STATUS_LABELS[status] || status.replace(/_/g, " ");
  if (status === "PAID") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        {label}
      </span>
    );
  }
  if (status === "PARTIALLY_PAID" || status === "SENT" || status === "AUTO_SUBMITTED" || status === "APPROVED") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
        {label}
      </span>
    );
  }
  if (status === "OVERDUE" || status === "CANCELLED") {
    return (
      <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
        {label}
      </span>
    );
  }
  return (
    <span className="rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      {label}
    </span>
  );
}
