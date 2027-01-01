"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FileCheck2,
  FileText,
  Lock,
  Phone,
  PhoneCall,
  Building2,
  Calendar,
  PlusCircle,
  Clock,
  MessageSquare,
  TrendingDown,
  Activity,
  PhoneIncoming,
  PhoneMissed,
  FileSpreadsheet,
  Upload,
  Download,
  Eye,
  ArrowRight,
  AlertCircle,
  Search,
  Send,
} from "lucide-react";
import {
  CallDirection,
  CallOutcome,
  NegotiationCase,
  NegotiationStage,
  PublicUser,
} from "@/types/portal";
import { formatDuration } from "@/lib/phone";
import { getEffectiveSavingsBaseline } from "@/lib/savingsEngine";
import {
  AgreementStatusBadge,
  CaseTrackBadge,
  getCaseTrackTheme,
  StatusBadge,
  VendorAccessBadge,
} from "./StatusBadge";
import PdfPreviewModal from "./PdfPreviewModal";
import {
  MiniRingKpiCard,
  MonthlySitesCompletionChart,
  SavingsTrendAreaChart,
  SignalActionKpiCard,
  StageDonutChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import { buildMonthlyCohorts, evaluateCaseSla } from "@/lib/sla";
import { REJECTION_REASONS } from "@/lib/constants";
import { AgreementDraftModal } from "./AgreementDraftModal";
import { SiteDetailView } from "./SiteDetailView";

export type VendorPage = "overview" | "stores" | "call-sheet" | "history";

interface FieldNegotiatorViewProps {
  user: PublicUser;
  page: VendorPage;
  onChangePage: (p: VendorPage) => void;
  cases: NegotiationCase[];
  onRefresh: () => Promise<void>;
  onGoToBills: () => void;
}

interface ParsedCallRow {
  propertyCode: string;
  phoneNumber: string;
  direction: CallDirection;
  outcome: CallOutcome;
  durationSeconds: number;
  stage?: "IN_DISCUSSION" | "APPROVED" | "REJECTED";
  agreedRent?: number;
  notes: string;
  startedAt?: string;
  validStatus: "READY" | "LOCKED" | "NOT_FOUND";
}

function pickRaw(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const match = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === candidate
    );
    if (match && row[match] !== undefined && row[match] !== null) {
      return row[match];
    }
  }
  return "";
}

function pickStr(row: Record<string, unknown>, candidates: string[]): string {
  const val = pickRaw(row, candidates);
  return val === undefined || val === null ? "" : String(val).trim();
}

export function FieldNegotiatorView({
  user,
  page,
  onChangePage,
  cases,
  onRefresh,
  onGoToBills,
}: FieldNegotiatorViewProps) {
  const [selectedId, setSelectedId] = useState<string>(cases[0]?.id || "");
  const [agreementCase, setAgreementCase] = useState<NegotiationCase | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; title: string } | null>(null);
  const [storeFilter, setStoreFilter] = useState<
    "ALL" | "ACTIVE" | "IN_DISCUSSION" | "APPROVED"
  >("ALL");

  const filteredCases = useMemo(() => {
    if (storeFilter === "ACTIVE") {
      return cases.filter((c) => c.vendorAccessStatus === "ACTIVE");
    }
    if (storeFilter === "IN_DISCUSSION") {
      return cases.filter((c) => c.stage === "IN_DISCUSSION");
    }
    if (storeFilter === "APPROVED") {
      return cases.filter((c) => c.stage === "APPROVED");
    }
    return cases;
  }, [cases, storeFilter]);

  useEffect(() => {
    if (
      (!selectedId || !cases.some((c) => c.id === selectedId)) &&
      cases.length > 0
    ) {
      setSelectedId(cases[0].id);
    }
  }, [cases, selectedId]);

  const activeCase = useMemo(
    () =>
      filteredCases.find((c) => c.id === selectedId) ||
      cases.find((c) => c.id === selectedId) ||
      filteredCases[0] ||
      cases[0] ||
      null,
    [cases, filteredCases, selectedId]
  );

  const isWorkAllowed = activeCase?.vendorAccessStatus === "ACTIVE";

  // Vendor aggregated metrics
  const metrics = useMemo(() => {
    const activeCount = cases.filter(
      (c) => c.vendorAccessStatus === "ACTIVE"
    ).length;
    const lockedCount = cases.length - activeCount;
    const assignedCount = cases.filter((c) => c.stage === "ASSIGNED").length;
    const discussionCount = cases.filter(
      (c) => c.stage === "IN_DISCUSSION"
    ).length;
    const approvedCases = cases.filter((c) => c.stage === "APPROVED");
    const rejectedCount = cases.filter((c) => c.stage === "REJECTED").length;

    const totalPortfolioRent = cases.reduce((sum, c) => sum + c.currentRent, 0);
    const monthlySaved = approvedCases.reduce(
      (sum, c) =>
        sum + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
      0
    );
    const allCalls = cases
      .flatMap((c) =>
        (c.callLogs || []).map((l) => ({
          ...l,
          propertyCode: c.propertyCode,
          clientName: c.clientName,
          area: c.area,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
    const attendedCalls = allCalls.filter(
      (l) => l.outcome === "ATTENDED"
    ).length;
    const missedCalls = allCalls.filter(
      (l) => l.outcome === "NOT_ATTENDED"
    ).length;
    const totalTalkSec = allCalls.reduce(
      (sum, l) => sum + (l.outcome === "ATTENDED" ? l.durationSeconds : 0),
      0
    );
    const allAudits = cases
      .flatMap((c) =>
        (c.auditTrail || []).map((a) => ({
          ...a,
          propertyCode: c.propertyCode,
          clientName: c.clientName,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

    const avgApprovedPct =
      approvedCases.length > 0
        ? Number(
            (
              approvedCases.reduce(
                (sum, c) => sum + (c.approvedPercent ?? 0),
                0
              ) / approvedCases.length
            ).toFixed(1)
          )
        : 0;

    const afterNegotiatedRent = cases.reduce(
      (sum, c) =>
        sum + (c.stage === "APPROVED" && c.agreedRent ? c.agreedRent : c.currentRent),
      0
    );
    const incomingCalls = allCalls.filter((l) => l.direction === "INCOMING").length;
    const outgoingCalls = allCalls.filter((l) => l.direction === "OUTGOING").length;
    const rentComparisonItems = [...cases]
      .sort((a, b) => (a.stage === "APPROVED" ? -1 : 1) - (b.stage === "APPROVED" ? -1 : 1))
      .slice(0, 12)
      .map((c) => ({
        id: c.id,
        code: c.propertyCode,
        label: c.clientName,
        beforeRent: c.currentRent,
        afterRent:
          c.agreedRent ?? (c.stage === "APPROVED" ? c.currentRent : c.targetRent),
        isApproved: c.stage === "APPROVED",
      }));

    const nowMs = Date.now();
    const slaItems = cases.map((c) => evaluateCaseSla(c, nowMs));
    const monthlyCohorts = buildMonthlyCohorts(cases, nowMs);
    const currentCohort = monthlyCohorts[monthlyCohorts.length - 1] || {
      totalSites: 0,
      completedSites: 0,
      inProgressSites: 0,
    };
    const inProgressCount = assignedCount + discussionCount;
    const criticalSlaCount = slaItems.filter((s) => s.heatTier === "CRITICAL").length;
    const hotSlaCount = slaItems.filter((s) => s.heatTier === "HOT").length;
    const warmSlaCount = slaItems.filter((s) => s.heatTier === "WARM").length;
    const coolSlaCount = slaItems.filter((s) => s.heatTier === "COOL").length;

    return {
      activeCount,
      lockedCount,
      assignedCount,
      discussionCount,
      inProgressCount,
      approvedCount: approvedCases.length,
      rejectedCount,
      totalPortfolioRent,
      afterNegotiatedRent,
      monthlySaved,
      annualSaved: monthlySaved * 12,
      allCalls,
      attendedCalls,
      missedCalls,
      incomingCalls,
      outgoingCalls,
      totalTalkSec,
      rentComparisonItems,
      allAudits,
      avgApprovedPct,
      slaItems,
      monthlyCohorts,
      thisMonthTotal: currentCohort.totalSites,
      thisMonthCompleted: currentCohort.completedSites,
      criticalSlaCount,
      hotSlaCount,
      warmSlaCount,
      coolSlaCount,
    };
  }, [cases]);

  // Manual "Add Status for Store" form state
  const [stage, setStage] = useState<"IN_DISCUSSION" | "APPROVED" | "REJECTED">(
    "IN_DISCUSSION"
  );
  const [agreedRent, setAgreedRent] = useState<string>("");
  const [proposedRent, setProposedRent] = useState<string>("");
  const [revisedRentFrom, setRevisedRentFrom] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [declineReasonChoice, setDeclineReasonChoice] = useState<string>("");
  const [feedbackPending, setFeedbackPending] = useState<boolean>(false);
  const [nextFollowUpDate, setNextFollowUpDate] = useState<string>("");
  const [detailCase, setDetailCase] = useState<NegotiationCase | null>(null);
  const [includeCall, setIncludeCall] = useState<boolean>(true);
  const [callDirection, setCallDirection] = useState<CallDirection>("OUTGOING");
  const [callOutcome, setCallOutcome] = useState<CallOutcome>("ATTENDED");
  const [talkMinutes, setTalkMinutes] = useState<string>("2");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Bulk Call Sheet upload state
  const callFileInputRef = useRef<HTMLInputElement>(null);
  const [callFileName, setCallFileName] = useState("");
  const [callPreviewRows, setCallPreviewRows] = useState<ParsedCallRow[]>([]);
  const [importingCalls, setImportingCalls] = useState(false);
  const [callImportMsg, setCallImportMsg] = useState<string | null>(null);
  const [callImportErr, setCallImportErr] = useState<string | null>(null);

  // History page filter state
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<
    "ALL" | "ATTENDED" | "NOT_ATTENDED" | "INCOMING" | "OUTGOING"
  >("ALL");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (!activeCase) return;
    const initStage: "IN_DISCUSSION" | "APPROVED" | "REJECTED" =
      activeCase.stage === "APPROVED"
        ? "APPROVED"
        : activeCase.stage === "REJECTED"
        ? "REJECTED"
        : "IN_DISCUSSION";
    setStage(initStage);
    setAgreedRent(String(activeCase.agreedRent ?? activeCase.currentRent));
    setProposedRent(activeCase.proposedRent ? String(activeCase.proposedRent) : "");
    setRevisedRentFrom(
      activeCase.revisedRentEffectiveDate || activeCase.agreementEffectiveDate || ""
    );
    setDescription("");
    setFormError(null);
    setIncludeCall(true);
    setCallDirection("OUTGOING");
    setCallOutcome("ATTENDED");
    setTalkMinutes("2");
  }, [activeCase?.id, activeCase?.currentRent, activeCase?.agreedRent]);

  const trimmedRent = agreedRent.trim();
  const numericAgreed = trimmedRent === "" ? 0 : Number(trimmedRent);
  const trimmedProposed = proposedRent.trim();
  const numericProposed = trimmedProposed === "" ? 0 : Number(trimmedProposed);
  const hasValidProposed =
    trimmedProposed !== "" && Number.isFinite(numericProposed) && numericProposed > 0;
  const hasValidRent =
    trimmedRent !== "" && Number.isFinite(numericAgreed) && numericAgreed > 0;
  const effectiveBaseline = activeCase
    ? getEffectiveSavingsBaseline({
        caseTrack: activeCase.caseTrack,
        currentRent: activeCase.currentRent,
        proposedRent: hasValidProposed ? numericProposed : activeCase.proposedRent,
      })
    : 0;
  const monthlySavingPreview =
    activeCase && hasValidRent
      ? Math.max(0, effectiveBaseline - numericAgreed)
      : 0;
  const approvedPercent =
    activeCase && hasValidRent && effectiveBaseline > 0
      ? Number(
          (
            ((effectiveBaseline - numericAgreed) / effectiveBaseline) *
            100
          ).toFixed(2)
        )
      : 0;

  const handleAddStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !isWorkAllowed) return;
    setFormError(null);
    setSaving(true);
    try {
      if (includeCall) {
        const durationSeconds =
          callOutcome === "ATTENDED"
            ? Math.max(1, Math.round((Number(talkMinutes) || 1) * 60))
            : 0;
        const res = await fetch(`/api/cases/${activeCase.id}/calls`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            direction: callDirection,
            outcome: callOutcome,
            phoneNumber: activeCase.landlordPhone || activeCase.storePhone,
            durationSeconds,
            notes: description,
            stage:
              callOutcome === "ATTENDED"
                ? (stage as NegotiationStage)
                : undefined,
            proposedRent:
              callOutcome === "ATTENDED" && hasValidProposed
                ? Math.round(numericProposed)
                : undefined,
            agreedRent:
              callOutcome === "ATTENDED" && hasValidRent
                ? Math.round(numericAgreed)
                : undefined,
            revisedRentEffectiveDate:
              callOutcome === "ATTENDED" && revisedRentFrom.trim()
                ? revisedRentFrom.trim()
                : undefined,
            nextFollowUpDate: nextFollowUpDate || undefined,
            rejectionFeedbackPending: feedbackPending,
            description: callOutcome === "ATTENDED" ? description : undefined,
            declineReason:
              callOutcome === "ATTENDED" && (stage === "REJECTED" || feedbackPending)
                ? declineReasonChoice || description
                : undefined,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setFormError(data?.error || "Could not submit status & call log.");
          return;
        }
        setDescription("");
        showToast(
          callOutcome === "ATTENDED"
            ? `Status added (${stage.replace("_", " ")}) & call logged!`
            : "Not-attended call status logged for Admin!"
        );
        await onRefresh();
      } else {
        const res = await fetch(`/api/cases/${activeCase.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: stage as NegotiationStage,
            proposedRent: hasValidProposed ? Math.round(numericProposed) : undefined,
            agreedRent: hasValidRent ? Math.round(numericAgreed) : undefined,
            revisedRentEffectiveDate: revisedRentFrom.trim() || undefined,
            nextFollowUpAt: nextFollowUpDate || undefined,
            rejectionFeedbackPending: feedbackPending,
            description,
            declineReason:
              stage === "REJECTED" || feedbackPending
                ? declineReasonChoice || description
                : undefined,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setFormError(data?.error || "Could not update store status.");
          return;
        }
        setDescription("");
        showToast(`Status update (${stage.replace("_", " ")}) added for Admin!`);
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  // Call Sheet Template Download
  const handleDownloadCallTemplate = async () => {
    const XLSX = await import("xlsx");
    const activeStores = cases.filter((c) => c.vendorAccessStatus === "ACTIVE");
    const sampleStore1 = activeStores[0] || cases[0];
    const sampleStore2 = activeStores[1] || sampleStore1;
    const rows = [
      {
        "Store ID": sampleStore1?.propertyCode || "SITE-101",
        "Phone Number": sampleStore1?.landlordPhone || "+91 98201 44510",
        Direction: "OUTGOING",
        Outcome: "ATTENDED",
        "Talk Minutes": 4.5,
        Stage: "IN_DISCUSSION",
        "Proposed Rent": sampleStore1
          ? Math.round(sampleStore1.currentRent * 0.9)
          : 135000,
        Notes: "Spoke with landlord, proposed 10% rent reduction.",
        "Call Date": new Date().toISOString().slice(0, 10),
      },
      {
        "Store ID": sampleStore2?.propertyCode || "SITE-102",
        "Phone Number": sampleStore2?.landlordPhone || "+91 99002 78123",
        Direction: "OUTGOING",
        Outcome: "NOT_ATTENDED",
        "Talk Minutes": 0,
        Stage: "",
        "Proposed Rent": "",
        Notes: "Landlord did not answer, will follow up tomorrow.",
        "Call Date": new Date().toISOString().slice(0, 10),
      },
    ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "CallLogs");
    XLSX.writeFile(wb, "rental-portal-call-sheet-template.xlsx");
    showToast("Sample Call Sheet template downloaded.");
  };

  // Export vendor call logs
  const handleExportMyCalls = async () => {
    const XLSX = await import("xlsx");
    const rows = metrics.allCalls.map((l) => ({
      "Store ID": l.propertyCode,
      "Store Name": l.clientName,
      "Phone Number": l.phoneNumber,
      Direction: l.direction,
      Outcome: l.outcome,
      "Duration (sec)": l.durationSeconds,
      "Updated Stage": l.resultingStage || "",
      "Discussed Rent": l.discussedRent || "",
      Notes: l.notes,
      Timestamp: new Date(l.startedAt).toLocaleString("en-IN"),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "MyCallLogs");
    XLSX.writeFile(wb, "rental-portal-vendor-calls.xlsx");
    showToast("Exported your call logs to Excel.");
  };

  // Parse uploaded call sheet (.xlsx / .csv)
  const handleCallFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCallFileName(file.name);
    setCallImportErr(null);
    setCallImportMsg(null);

    const buffer = await file.arrayBuffer();
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

    const caseByCode = new Map(
      cases.map((c) => [c.propertyCode.trim().toLowerCase(), c])
    );

    const parsed: ParsedCallRow[] = rawRows
      .map((r): ParsedCallRow | null => {
        const propertyCode = pickStr(r, [
          "storeid",
          "siteid",
          "propertycode",
          "code",
          "storecode",
        ]);
        if (!propertyCode) return null;

        const dirRaw = pickStr(r, ["direction", "calldirection", "type"]).toUpperCase();
        const direction: CallDirection = dirRaw.includes("IN")
          ? "INCOMING"
          : "OUTGOING";

        const outRaw = pickStr(r, [
          "outcome",
          "callstatus",
          "status",
          "attended",
          "received",
        ]).toUpperCase();
        const outcome: CallOutcome =
          outRaw.includes("NOT") ||
          outRaw.includes("MISS") ||
          outRaw.includes("NO") ||
          outRaw.includes("UNANSWER")
            ? "NOT_ATTENDED"
            : "ATTENDED";

        const minsStr = pickStr(r, [
          "talkminutes",
          "durationminutes",
          "minutes",
          "mins",
        ]);
        const secsStr = pickStr(r, [
          "durationseconds",
          "durationsec",
          "seconds",
          "duration",
          "talktime",
        ]);
        let durationSeconds = 0;
        if (outcome === "ATTENDED") {
          if (minsStr && !Number.isNaN(Number(minsStr))) {
            durationSeconds = Math.max(0, Math.round(Number(minsStr) * 60));
          } else if (secsStr && !Number.isNaN(Number(secsStr))) {
            durationSeconds = Math.max(0, Math.round(Number(secsStr)));
          } else {
            durationSeconds = 60;
          }
        }

        const stageRaw = pickStr(r, [
          "stage",
          "storestage",
          "resultingstage",
          "negotiationstage",
        ])
          .toUpperCase()
          .replace(/\s+/g, "_");
        let parsedStage: ParsedCallRow["stage"] = undefined;
        if (stageRaw.includes("APPROV")) parsedStage = "APPROVED";
        else if (stageRaw.includes("REJECT") || stageRaw.includes("DECLIN"))
          parsedStage = "REJECTED";
        else if (stageRaw.includes("DISCUSS")) parsedStage = "IN_DISCUSSION";

        const rentRaw = pickStr(r, [
          "proposedrent",
          "approvedrent",
          "agreedrent",
          "discussedrent",
          "rent",
        ]).replace(/[^\d]/g, "");
        const agreedRent = rentRaw ? Number(rentRaw) : undefined;

        const phoneNumber = pickStr(r, [
          "phonenumber",
          "phone",
          "contactno",
          "contact",
          "mobile",
        ]);
        const notes = pickStr(r, [
          "notes",
          "description",
          "remarks",
          "summary",
          "discussion",
        ]);
        const startedAt = pickStr(r, ["calldate", "date", "startedat", "timestamp"]);

        const matched = caseByCode.get(propertyCode.toLowerCase());
        const validStatus: ParsedCallRow["validStatus"] = !matched
          ? "NOT_FOUND"
          : matched.vendorAccessStatus !== "ACTIVE"
          ? "LOCKED"
          : "READY";

        return {
          propertyCode,
          phoneNumber:
            phoneNumber || matched?.landlordPhone || matched?.storePhone || "",
          direction,
          outcome,
          durationSeconds,
          stage: parsedStage,
          agreedRent: agreedRent && agreedRent > 0 ? agreedRent : undefined,
          notes,
          startedAt: startedAt || undefined,
          validStatus,
        };
      })
      .filter((x): x is ParsedCallRow => x !== null);

    setCallPreviewRows(parsed);
    e.target.value = "";
  };

  const handleConfirmCallImport = async () => {
    if (callPreviewRows.length === 0) return;
    setImportingCalls(true);
    setCallImportErr(null);
    setCallImportMsg(null);
    try {
      const res = await fetch("/api/vendor/calls/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: callPreviewRows.map((r) => ({
            propertyCode: r.propertyCode,
            phoneNumber: r.phoneNumber,
            direction: r.direction,
            outcome: r.outcome,
            durationSeconds: r.durationSeconds,
            stage: r.stage,
            agreedRent: r.agreedRent,
            notes: r.notes,
            startedAt: r.startedAt,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setCallImportErr(data?.error || "Failed to import call log rows.");
        return;
      }
      setCallPreviewRows([]);
      setCallFileName("");
      setCallImportMsg(
        `Uploaded ${data.importedCount} call log(s) to database.${
          data.skippedCount > 0 ? ` (${data.skippedCount} skipped)` : ""
        }`
      );
      if (data.errors?.length) {
        setCallImportErr(data.errors.slice(0, 3).join(" | "));
      }
      await onRefresh();
    } finally {
      setImportingCalls(false);
    }
  };

  const filteredHistoryCalls = useMemo(() => {
    const q = historySearch.toLowerCase().trim();
    return metrics.allCalls.filter((l) => {
      const matchesQ =
        !q ||
        l.propertyCode.toLowerCase().includes(q) ||
        l.clientName.toLowerCase().includes(q) ||
        l.phoneNumber.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q);
      const matchesF =
        historyFilter === "ALL" ||
        l.outcome === historyFilter ||
        l.direction === historyFilter;
      return matchesQ && matchesF;
    });
  }, [metrics.allCalls, historySearch, historyFilter]);

  if (cases.length === 0) {
    return (
      <div className="rounded-2xl bg-white border border-[#E5E7EB] p-12 text-center space-y-3 animate-fade-up">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF3EE] text-[#F15A24] flex items-center justify-center mx-auto">
          <Building2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-[#18181B]">
          No Stores Assigned to {user.name} Yet
        </h2>
        <p className="text-xs text-[#52525B] max-w-md mx-auto">
          Once Admin assigns and activates sites for your account, you can
          manage statuses and upload call sheets here.
        </p>
      </div>
    );
  }

  const activeDetailCase = detailCase
    ? cases.find((c) => c.id === detailCase.id) || detailCase
    : null;

  if (activeDetailCase) {
    return (
      <div className="space-y-4">
        <SiteDetailView
          siteCase={activeDetailCase}
          role="VENDOR"
          onBack={() => setDetailCase(null)}
          onRefresh={onRefresh}
          onOpenAgreementModal={(c) => setAgreementCase(c)}
        />
        {agreementCase && (
          <AgreementDraftModal
            siteCase={agreementCase}
            role="VENDOR"
            onClose={() => setAgreementCase(null)}
            onSaved={async () => {
              await onRefresh();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 rounded-xl bg-[#18181B] text-white px-4 py-3 shadow-lg flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[#F15A24] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Clean Page Switcher Sub-Header */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-[#E5E7EB] rounded-2xl p-1.5 w-fit">
        {(
          [
            ["overview", "1. Dashboard Overview"],
            ["stores", `2. Stores & Add Status (${cases.length})`],
            ["call-sheet", "3. Upload Call Sheet (.xlsx)"],
            ["history", `4. Call & Audit History (${metrics.allCalls.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => onChangePage(key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              page === key
                ? "bg-[#F15A24] text-white"
                : "text-[#52525B] hover:text-[#18181B] hover:bg-[#F3F4F6]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ==================== PAGE 1: VENDOR OVERVIEW ==================== */}
      {page === "overview" && (
        <div className="space-y-5">
          {/* Row 1: Assigned, Completed & In Progress, This Month Sites, Monthly Savings CTA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <MiniRingKpiCard
              metric={`${cases.length}`}
              title="Assigned Sites"
              subtitle={`${metrics.inProgressCount} In Progress • ${metrics.approvedCount} Completed`}
              ringValue={`${metrics.activeCount}`}
              ringPercent={
                cases.length > 0
                  ? Math.round((metrics.activeCount / cases.length) * 100)
                  : 0
              }
              ringColor="#FF5800"
              ringTrackColor="#FFAC80"
              legends={[
                { label: `IN PROGRESS (${metrics.inProgressCount})`, color: "#FF5800" },
                { label: `COMPLETED (${metrics.approvedCount})`, color: "#121214" },
              ]}
              onAddClick={() => onChangePage("stores")}
            />

            <MiniRingKpiCard
              metric={`${metrics.thisMonthCompleted}/${metrics.thisMonthTotal}`}
              title="This Month Done"
              subtitle={`Total ${metrics.approvedCount} Completed • Avg ${metrics.avgApprovedPct}% cut`}
              ringValue={
                metrics.thisMonthTotal > 0
                  ? `${Math.round((metrics.thisMonthCompleted / metrics.thisMonthTotal) * 100)}%`
                  : "0%"
              }
              ringPercent={
                metrics.thisMonthTotal > 0
                  ? Math.round((metrics.thisMonthCompleted / metrics.thisMonthTotal) * 100)
                  : 0
              }
              ringColor="#121214"
              ringTrackColor="#FFAC80"
              legends={[
                { label: `COMPLETED (${metrics.thisMonthCompleted})`, color: "#FF5800" },
                { label: `THIS MONTH TOTAL (${metrics.thisMonthTotal})`, color: "#121214" },
              ]}
              onAddClick={() => onChangePage("stores")}
            />

            <MiniRingKpiCard
              metric={`${metrics.allCalls.length}`}
              title="Calls & SLA"
              subtitle={`${metrics.criticalSlaCount + metrics.hotSlaCount} SLA Priority • ${formatDuration(metrics.totalTalkSec)}`}
              ringValue={`${metrics.attendedCalls}`}
              ringPercent={
                metrics.allCalls.length > 0
                  ? Math.round((metrics.attendedCalls / metrics.allCalls.length) * 100)
                  : 0
              }
              segments={[
                { value: metrics.attendedCalls, color: "#FF5800" },
                { value: metrics.missedCalls, color: "#121214" },
                { value: metrics.outgoingCalls, color: "#FFAC80" },
              ]}
              legends={[
                { label: `ATTENDED (${metrics.attendedCalls})`, color: "#FF5800" },
                { label: `MISSED (${metrics.missedCalls})`, color: "#121214" },
                { label: `SLA BREACH/HOT (${metrics.criticalSlaCount + metrics.hotSlaCount})`, color: "#DC2626" },
              ]}
              onAddClick={() => onChangePage("call-sheet")}
            />

            <SignalActionKpiCard
              eyebrow={`Vendor Payout (3 Mos): ₹${(metrics.monthlySaved * 3).toLocaleString("en-IN")}`}
              amount={`₹${metrics.monthlySaved.toLocaleString("en-IN")}`}
              unit="/mo saved"
              ctaLabel="Open Store Queue →"
              onClick={() => onChangePage("stores")}
              tone="orange"
            />
          </div>

          {/* Vendor SLA Deadlines Bar (48h Discussion & 7-8d Closure) */}
          <div className="rounded-xl bg-[#121214] text-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
                Vendor Negotiation SLA Rules
              </div>
              <div className="text-xs font-semibold text-white/90">
                1) Move newly assigned sites to <strong className="text-[#FF5800]">In Discussion within 48 hrs</strong> • 2) Close deals (<strong className="text-emerald-400">Approved / Rejected</strong>) within <strong className="text-[#FFAC80]">7–8 days</strong>.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold shrink-0">
              {metrics.criticalSlaCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstUrgent = metrics.slaItems.find(
                      (s) => s.heatTier === "CRITICAL"
                    );
                    if (firstUrgent) {
                      setSelectedId(firstUrgent.caseId);
                    }
                    onChangePage("stores");
                  }}
                  className="rounded-full bg-red-600 hover:bg-red-700 text-white px-3 py-1 transition"
                >
                  {metrics.criticalSlaCount} Overdue — Open Queue →
                </button>
              )}
              {metrics.hotSlaCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstHot = metrics.slaItems.find(
                      (s) => s.heatTier === "HOT"
                    );
                    if (firstHot) {
                      setSelectedId(firstHot.caseId);
                    }
                    onChangePage("stores");
                  }}
                  className="rounded-full bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1 transition"
                >
                  {metrics.hotSlaCount} Due Now
                </button>
              )}
              <span className="rounded-full bg-white/10 text-white px-3 py-1">
                {metrics.coolSlaCount} On Track
              </span>
            </div>
          </div>

          {/* Row 2: Vertical Before vs After Rent Columns (7) + Reduction Trend (5) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7">
              <VerticalRentColumnChart
                title="Before vs Negotiated Rent"
                badgeText={`${cases.length} Assigned Stores`}
                items={metrics.rentComparisonItems}
                emptyText="Assign or unlock stores to compare before vs negotiated rents."
              />
            </div>

            <div className="xl:col-span-5">
              <SavingsTrendAreaChart
                title="Savings by Store"
                badgeText={`₹${metrics.annualSaved.toLocaleString("en-IN")}/yr`}
                points={metrics.rentComparisonItems.map((item) => {
                  const saved = Math.max(0, item.beforeRent - item.afterRent);
                  return {
                    label: item.code,
                    value: saved,
                    formatted: `₹${saved.toLocaleString("en-IN")}/mo`,
                  };
                })}
              />
            </div>
          </div>

          {/* Row 3: 3-Chart Row (Monthly Total vs Completed + Progress Donut + SLA & Calls Donut) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5">
              <MonthlySitesCompletionChart
                title="This Month Total vs Completed Sites"
                cohorts={metrics.monthlyCohorts}
              />
            </div>

            <div className="xl:col-span-3">
              <StageDonutChart
                title="Assigned Breakdown"
                badgeText={`${cases.length} Sites`}
                centerValue={`${metrics.approvedCount}/${cases.length}`}
                centerLabel="Completed"
                segments={[
                  { label: "Completed", value: metrics.approvedCount, color: "#FF5800" },
                  { label: "In Progress", value: metrics.discussionCount, color: "#FFAC80" },
                  { label: "Pending 48h", value: metrics.assignedCount, color: "#121214" },
                  { label: "Rejected", value: metrics.rejectedCount, color: "#9CA3AF" },
                ]}
              />
            </div>

            <div className="xl:col-span-4">
              <StageDonutChart
                title="SLA & Call Health"
                subtitle={`Talk time: ${formatDuration(metrics.totalTalkSec)}`}
                badgeText={`${metrics.allCalls.length} Calls`}
                centerValue={`${metrics.criticalSlaCount + metrics.hotSlaCount}`}
                centerLabel="SLA Action"
                segments={[
                  { label: "Cool / On Track", value: metrics.coolSlaCount, color: "#059669" },
                  { label: "Warm / Hot Due", value: metrics.warmSlaCount + metrics.hotSlaCount, color: "#FF5800" },
                  { label: "Overdue (>48h / >8d)", value: metrics.criticalSlaCount, color: "#DC2626" },
                  { label: "Attended Calls", value: metrics.attendedCalls, color: "#121214" },
                ]}
              />
            </div>
          </div>

          {/* Quick Actions Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => onChangePage("stores")}
              className="text-left rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#F15A24] p-5 transition flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-[#F15A24]">
                  Add Store Status
                </div>
                <div className="text-sm font-extrabold text-[#18181B] mt-1">
                  Update Stage &amp; Proposed Rent
                </div>
                <p className="text-xs text-[#52525B] mt-1">
                  Submit In Discussion, Approved, or Rejected status per store.
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-[#F15A24] group-hover:translate-x-1 transition-transform shrink-0" />
            </button>

            <button
              onClick={() => onChangePage("call-sheet")}
              className="text-left rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#F15A24] p-5 transition flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-[#F15A24]">
                  Bulk Call Import
                </div>
                <div className="text-sm font-extrabold text-[#18181B] mt-1">
                  Upload Call Sheet (.xlsx / .csv)
                </div>
                <p className="text-xs text-[#52525B] mt-1">
                  Log dozens of calls &amp; status updates from Excel in one click.
                </p>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-[#F15A24] shrink-0" />
            </button>

            <button
              onClick={() => onChangePage("history")}
              className="text-left rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#F15A24] p-5 transition flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-[#F15A24]">
                  Logs &amp; Export
                </div>
                <div className="text-sm font-extrabold text-[#18181B] mt-1">
                  View Call &amp; Audit History
                </div>
                <p className="text-xs text-[#52525B] mt-1">
                  Search all {metrics.allCalls.length} calls and export reports.
                </p>
              </div>
              <Clock className="w-5 h-5 text-[#F15A24] shrink-0" />
            </button>
          </div>

          {/* Active Stores Queue Preview */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-hidden">
            <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#18181B]">
                  Assigned Stores Snapshot
                </h3>
                <p className="text-xs text-[#52525B]">
                  Click any store to jump straight to its Add Status page
                </p>
              </div>
              <button
                onClick={() => onChangePage("stores")}
                className="text-xs font-bold text-[#F15A24] hover:underline"
              >
                Open Stores Page →
              </button>
            </div>
            <div className="divide-y divide-[#F3F4F6]">
              {cases.slice(0, 6).map((c) => (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8F9FB] transition"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#F15A24]">
                        {c.propertyCode}
                      </span>
                      <StatusBadge stage={c.stage} />
                      <VendorAccessBadge status={c.vendorAccessStatus} />
                    </div>
                    <div className="text-sm font-bold text-[#18181B]">
                      {c.clientName}
                    </div>
                    <div className="text-xs text-[#52525B]">
                      {c.area} • Landlord: {c.landlordName || "—"} (
                      {c.landlordPhone || "—"})
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-xs font-bold text-[#18181B]">
                        Existing: ₹{c.currentRent.toLocaleString("en-IN")}
                      </div>
                      <div className="text-[11px] font-semibold text-[#F15A24]">
                        Target: ₹{c.targetRent.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setSelectedId(c.id);
                        onChangePage("stores");
                      }}
                      className="rounded-xl bg-[#18181B] hover:bg-[#F15A24] text-white px-3.5 py-2 text-xs font-bold transition"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== PAGE 2: STORES & ADD STATUS ==================== */}
      {page === "stores" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Assigned Stores Queue */}
          <div className="lg:col-span-4 space-y-3">
            <div className="rounded-2xl bg-[#18181B] text-white p-4 space-y-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFD8C7]">
                  Assigned Stores Queue
                </div>
                <h2 className="text-base font-extrabold mt-0.5">
                  Select Store ({filteredCases.length})
                </h2>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
                {(
                  [
                    ["ALL", "All"],
                    ["ACTIVE", "Active"],
                    ["IN_DISCUSSION", "Discuss"],
                    ["APPROVED", "Approved"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setStoreFilter(key)}
                    className={`py-1.5 rounded-lg transition ${
                      storeFilter === key
                        ? "bg-[#F15A24] text-white"
                        : "bg-white/10 text-white/80 hover:bg-white/20"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
              {filteredCases.length === 0 ? (
                <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6 text-center text-xs font-semibold text-[#52525B]">
                  No stores match this filter.
                </div>
              ) : (
                filteredCases.map((c) => {
                  const isSelected = activeCase?.id === c.id;
                  const tTheme = getCaseTrackTheme(c.caseTrack);
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full text-left p-4 rounded-2xl border ${tTheme.borderClass} transition ${
                        isSelected
                          ? "bg-white ring-2 ring-[#FF5800] border-[#FF5800]"
                          : "bg-white border-[#E5E7EB] hover:border-gray-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono text-xs font-bold px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: tTheme.softHex,
                            color: tTheme.hex,
                          }}
                        >
                          {c.propertyCode}
                        </span>
                        <StatusBadge stage={c.stage} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <CaseTrackBadge
                          track={c.caseTrack}
                          daysToExpiry={c.daysToExpiry}
                        />
                        <AgreementStatusBadge status={c.agreementStatus} />
                      </div>
                      <div className="font-bold text-[#18181B] mt-1.5">
                        {c.clientName}
                      </div>
                      <div className="text-xs text-[#52525B] mt-0.5">
                        {c.area} • Landlord: {c.landlordName || "—"}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-[#18181B]">
                        <span>₹{c.currentRent.toLocaleString("en-IN")}/mo</span>
                        {c.agreedRent && c.agreedRent < c.currentRent && (
                          <span className="text-[11px] text-emerald-700 font-extrabold">
                            → ₹{c.agreedRent.toLocaleString("en-IN")} (
                            {c.approvedPercent ?? 0}%)
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-[#F3F4F6]">
                        <VendorAccessBadge status={c.vendorAccessStatus} />
                        {(() => {
                          const sla = evaluateCaseSla(c);
                          return (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                sla.heatTier === "CRITICAL"
                                  ? "bg-red-100 text-red-700"
                                  : sla.heatTier === "HOT"
                                  ? "bg-[#FFF3ED] text-[#FF5800]"
                                  : sla.heatTier === "WARM"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-[#F4F5F7] text-[#424242]"
                              }`}
                            >
                              {sla.remainingLabel}
                            </span>
                          );
                        })()}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Store Info & Personal Add Status Form */}
          <div className="lg:col-span-8 space-y-5">
            {activeCase && (() => {
              const activeTheme = getCaseTrackTheme(activeCase.caseTrack);
              return (
              <>
                <div className={`rounded-2xl bg-white border border-[#E5E7EB] ${activeTheme.borderClass} p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4`}>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-lg font-mono text-xs font-bold px-2.5 py-0.5"
                        style={{
                          backgroundColor: activeTheme.softHex,
                          color: activeTheme.hex,
                        }}
                      >
                        {activeCase.propertyCode}
                      </span>
                      <StatusBadge stage={activeCase.stage} />
                      <VendorAccessBadge status={activeCase.vendorAccessStatus} />
                      <CaseTrackBadge
                        track={activeCase.caseTrack}
                        daysToExpiry={activeCase.daysToExpiry}
                      />
                    </div>
                    <div
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold"
                      style={{
                        backgroundColor: activeTheme.softHex,
                        color: activeTheme.hex,
                      }}
                    >
                      Execution Playbook: {activeTheme.flowHint}
                    </div>
                    <h2 className="text-xl font-extrabold text-[#18181B]">
                      {activeCase.clientName}
                    </h2>
                    <div className="text-xs text-[#52525B]">
                      <strong>Landlord:</strong> {activeCase.landlordName || "—"}{" "}
                      • <strong>Locality:</strong> {activeCase.area}
                    </div>
                    <div className="text-xs text-[#52525B]">
                      <strong>Registered Address:</strong>{" "}
                      {activeCase.propertyAddress}
                      {activeCase.city ? `, ${activeCase.city}` : ""}
                      {activeCase.state ? `, ${activeCase.state}` : ""}
                      {activeCase.pincode ? ` - ${activeCase.pincode}` : ""}
                    </div>
                    <div className="text-[11px] text-[#52525B] flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>
                        <strong>Type:</strong>{" "}
                        {activeCase.premisesType || "Commercial"}
                        {activeCase.carpetAreaSqFt
                          ? ` (${activeCase.carpetAreaSqFt} sq.ft.)`
                          : ""}
                      </span>
                      {activeCase.agreementRegNo && (
                        <span>
                          <strong>Reg No:</strong>{" "}
                          <span className="font-mono">
                            {activeCase.agreementRegNo}
                          </span>
                        </span>
                      )}
                      <span>
                        <strong>Target Rent:</strong>{" "}
                        <span className="font-bold text-[#F15A24]">
                          ₹{activeCase.targetRent.toLocaleString("en-IN")}/mo
                        </span>
                      </span>
                      {activeCase.securityDeposit && (
                        <span>
                          <strong>Deposit:</strong> ₹
                          {activeCase.securityDeposit.toLocaleString("en-IN")}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#18181B] pt-1">
                      {activeCase.landlordPhone && (
                        <a
                          href={`tel:${activeCase.landlordPhone.replace(/\s+/g, "")}`}
                          className="inline-flex items-center gap-1 font-mono text-[#F15A24] font-bold hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          Call Landlord: {activeCase.landlordPhone}
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Building2 className="w-3.5 h-3.5 text-[#F15A24]" />
                        Store: {activeCase.storePhone || "—"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Calendar className="w-3.5 h-3.5 text-[#F15A24]" />
                        Live: {activeCase.liveDate || "—"}
                        {activeCase.leaseEndDate
                          ? ` → Ends: ${activeCase.leaseEndDate}`
                          : ""}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#18181B] text-white px-4 py-3.5 text-right shrink-0 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-[#FFD8C7]">
                      Existing Store Rent
                    </div>
                    <div className="text-xl font-extrabold tabular-nums">
                      ₹{activeCase.currentRent.toLocaleString("en-IN")}
                    </div>
                    {activeCase.agreedRent && (
                      <div className="text-xs font-bold text-emerald-400">
                        {activeCase.stage === "APPROVED"
                          ? "Approved"
                          : "Current Proposal"}
                        : ₹{activeCase.agreedRent.toLocaleString("en-IN")} (
                        {activeCase.approvedPercent ?? 0}%)
                      </div>
                    )}
                    <div className="pt-1.5 flex justify-end gap-3 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() =>
                          setPdfPreview({
                            url: `/api/contracts/${activeCase.id}/pdf`,
                            title: `${activeCase.propertyCode} — Site Summary PDF`,
                          })
                        }
                        className="text-[11px] font-bold text-white hover:text-[#FFD8C7] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        Preview
                      </button>
                      <a
                        href={`/api/contracts/${activeCase.id}/pdf?download=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-bold text-[#FFD8C7] hover:text-white inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" />
                        Summary PDF
                      </a>
                      {activeCase.billId && (
                        <button
                          onClick={onGoToBills}
                          className="text-[11px] font-bold text-white hover:text-[#F15A24]"
                        >
                          View Payout (3×)
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {!isWorkAllowed ? (
                  <div className="rounded-2xl bg-white border border-[#E5E7EB] border-l-4 border-l-[#F15A24] p-6 flex items-start gap-4">
                    <Lock className="w-6 h-6 text-[#F15A24] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-base font-extrabold text-[#18181B]">
                        Store{" "}
                        {activeCase.vendorAccessStatus === "PAUSED"
                          ? "Paused"
                          : "Locked"}{" "}
                        by Admin
                      </h3>
                      <p className="text-xs text-[#52525B] mt-1">
                        Admin decides when you can work on each store. Adding
                        status updates unlocks once Admin activates this store.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(activeCase.stage === "APPROVED" ||
                      activeCase.caseTrack === "LEASE_RENEWAL") && (
                      <div className="rounded-2xl bg-[#18181B] text-white p-5 border-l-4 border-l-[#F15A24] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFD8C7] flex items-center gap-1">
                              <FileCheck2 className="w-3.5 h-3.5 text-[#F15A24]" />
                              {activeCase.caseTrack === "LEASE_RENEWAL"
                                ? "Lease Renewal Agreement & Addendum"
                                : "Rent Reduction Addendum"}
                            </span>
                            <AgreementStatusBadge status={activeCase.agreementStatus} />
                          </div>
                          <h3 className="text-base font-extrabold">
                            {activeCase.agreementStatus === "APPROVED_SENT"
                              ? "Approved by Admin & Sent to Site Owner"
                              : activeCase.agreementStatus === "PENDING_ADMIN"
                              ? "Draft Submitted — Waiting for Admin Approval"
                              : "Rent Approved — Draft Legal Agreement & Addendum"}
                          </h3>
                          <p className="text-xs text-white/75">
                            Pre-built under Registration Act Sec. 17, TPA Sec. 105/106/116, Model Tenancy Act, TDS Sec. 194-I &amp; 18% GST rules.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {activeCase.agreementStatus !== "NONE" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setPdfPreview({
                                    url: `/api/cases/${activeCase.id}/agreement/pdf`,
                                    title: `${activeCase.propertyCode} — Legal Agreement PDF`,
                                  })
                                }
                                className="rounded-xl bg-white text-[#121214] hover:bg-[#FFF3ED] px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#FF5800]" />
                                Preview PDF
                              </button>
                              <a
                                href={`/api/cases/${activeCase.id}/agreement/pdf?download=1`}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <FileText className="w-3.5 h-3.5 text-[#FFD8C7]" />
                                Legal PDF
                              </a>
                              <a
                                href={`/api/cases/${activeCase.id}/agreement/docx`}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-xl bg-blue-500/80 hover:bg-blue-600 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <FileText className="w-3.5 h-3.5 text-white" />
                                Word (.docx)
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setAgreementCase(activeCase)}
                            className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {activeCase.agreementStatus === "APPROVED_SENT"
                              ? "View / Update Agreement"
                              : activeCase.agreementStatus === "PENDING_ADMIN"
                              ? "Edit Draft"
                              : "Draft Agreement & Addendum"}
                          </button>
                        </div>
                      </div>
                    )}

                    <form
                      onSubmit={handleAddStatus}
                      className="rounded-2xl bg-white border border-[#E5E7EB] p-5 sm:p-6 space-y-4"
                    >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                          Vendor Store Update
                        </span>
                        <h3 className="text-lg font-extrabold text-[#18181B] flex items-center gap-2 mt-0.5">
                          <PlusCircle className="w-5 h-5 text-[#F15A24]" />
                          Add Status for {activeCase.propertyCode}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailCase(activeCase)}
                          className="rounded-lg bg-[#FFF3ED] border border-[#FFAC80] text-[#C2410C] px-2.5 py-1 text-xs font-bold"
                        >
                          Full Site Page →
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangePage("call-sheet")}
                          className="text-xs font-bold text-[#F15A24] hover:underline"
                        >
                          Or Upload Call Sheet →
                        </button>
                        <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer rounded-full bg-[#18181B] text-white px-3.5 py-1.5">
                          <input
                            type="checkbox"
                            checked={includeCall}
                            onChange={(e) => setIncludeCall(e.target.checked)}
                            className="accent-[#F15A24]"
                          />
                          <PhoneCall className="w-3.5 h-3.5 text-[#F15A24]" />
                          <span>Include Call Log</span>
                        </label>
                      </div>
                    </div>

                    {formError && (
                      <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{formError}</span>
                      </div>
                    )}

                    {includeCall && (
                      <div className="rounded-xl bg-[#F3F4F6] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block font-bold text-[#18181B] mb-1">
                            Call Direction
                          </label>
                          <select
                            value={callDirection}
                            onChange={(e) =>
                              setCallDirection(e.target.value as CallDirection)
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] font-bold text-[#18181B]"
                          >
                            <option value="OUTGOING">Outgoing Call</option>
                            <option value="INCOMING">Incoming Call</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#18181B] mb-1">
                            Call Status
                          </label>
                          <select
                            value={callOutcome}
                            onChange={(e) =>
                              setCallOutcome(e.target.value as CallOutcome)
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] font-bold text-[#18181B]"
                          >
                            <option value="ATTENDED">Attended (Talked)</option>
                            <option value="NOT_ATTENDED">Not Attended</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#18181B] mb-1">
                            Talk Duration (Minutes)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            disabled={callOutcome === "NOT_ATTENDED"}
                            value={
                              callOutcome === "NOT_ATTENDED" ? "0" : talkMinutes
                            }
                            onChange={(e) => setTalkMinutes(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] font-mono font-bold text-[#18181B] disabled:opacity-50"
                          />
                        </div>
                      </div>
                    )}

                    {(!includeCall || callOutcome === "ATTENDED") && (
                      <>
                        <div>
                          <label className="block text-xs font-bold text-[#18181B] mb-1.5">
                            Select Store Stage
                          </label>
                          <div className="grid grid-cols-3 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setStage("IN_DISCUSSION")}
                              className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition ${
                                stage === "IN_DISCUSSION"
                                  ? "bg-[#F15A24] text-white border-[#F15A24]"
                                  : "bg-white text-[#18181B] border-[#E5E7EB] hover:border-[#F15A24]"
                              }`}
                            >
                              In Discussion
                            </button>
                            <button
                              type="button"
                              onClick={() => setStage("APPROVED")}
                              className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition ${
                                stage === "APPROVED"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-white text-[#18181B] border-[#E5E7EB] hover:border-emerald-500"
                              }`}
                            >
                              Approved
                            </button>
                            <button
                              type="button"
                              onClick={() => setStage("REJECTED")}
                              className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition ${
                                stage === "REJECTED"
                                  ? "bg-red-600 text-white border-red-600"
                                  : "bg-white text-[#18181B] border-[#E5E7EB] hover:border-red-500"
                              }`}
                            >
                              Rejected
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-indigo-800 mb-1">
                                Landlord Proposed Rent (₹/mo)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={proposedRent}
                                placeholder={
                                  activeCase.caseTrack === "LEASE_RENEWAL"
                                    ? "Landlord ask (e.g. 90000)"
                                    : "Optional"
                                }
                                onChange={(e) => setProposedRent(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 focus:border-indigo-500 focus:bg-white text-sm font-extrabold text-[#18181B] tabular-nums focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#18181B] mb-1">
                                {stage === "APPROVED"
                                  ? "Negotiated / Approved Rent (₹/mo)"
                                  : "Negotiated Offer Rent (₹/mo)"}
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={agreedRent}
                                placeholder={String(activeCase.currentRent)}
                                onChange={(e) => setAgreedRent(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-sm font-extrabold text-[#18181B] tabular-nums focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#18181B] mb-1">
                                Revised Rent Effective From
                              </label>
                              <input
                                type="text"
                                value={revisedRentFrom}
                                onChange={(e) => setRevisedRentFrom(e.target.value)}
                                placeholder="e.g., Jan 2027"
                                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-sm font-bold text-[#18181B] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#18181B] mb-1">
                                Percentage Approved / Savings
                              </label>
                              <div
                                className={`px-3.5 py-2.5 rounded-xl border text-sm font-extrabold tabular-nums ${
                                  !hasValidRent ||
                                  (monthlySavingPreview === 0 &&
                                    numericAgreed === effectiveBaseline)
                                    ? "bg-[#F3F4F6] border-[#E5E7EB] text-[#18181B]"
                                    : monthlySavingPreview > 0
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : "bg-red-50 border-red-200 text-red-700"
                                }`}
                              >
                                {!hasValidRent
                                  ? "Enter rent (0% saved)"
                                  : monthlySavingPreview > 0
                                  ? `${approvedPercent}% (₹${monthlySavingPreview.toLocaleString("en-IN")}/mo saved)`
                                  : numericAgreed === effectiveBaseline
                                  ? "0% (Flat / Unchanged)"
                                  : `+${Math.abs(approvedPercent)}% above baseline`}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="text-[11px] font-bold text-[#52525B]">
                              Quick Rent:
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAgreedRent(String(activeCase.currentRent))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                numericAgreed === activeCase.currentRent
                                  ? "bg-[#18181B] text-white border-[#18181B]"
                                  : "bg-white text-[#18181B] border-[#E5E7EB] hover:border-[#F15A24]"
                              }`}
                            >
                              Keep Same (₹
                              {activeCase.currentRent.toLocaleString("en-IN")})
                            </button>
                            {[10, 15, 20, 25].map((pct) => {
                              const preset = Math.round(
                                activeCase.currentRent * (1 - pct / 100)
                              );
                              return (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setAgreedRent(String(preset))}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                    numericAgreed === preset
                                      ? "bg-[#F15A24] text-white border-[#F15A24]"
                                      : "bg-white text-[#18181B] border-[#E5E7EB] hover:border-[#F15A24]"
                                  }`}
                                >
                                  -{pct}% (₹{preset.toLocaleString("en-IN")})
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div>
                              <label className="block text-xs font-bold text-[#18181B] mb-1">
                                Next Follow-Up Date
                              </label>
                              <input
                                type="date"
                                value={nextFollowUpDate}
                                onChange={(e) => setNextFollowUpDate(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] text-xs font-semibold"
                              />
                            </div>
                            <div className="flex items-end pb-2">
                              <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={feedbackPending}
                                  onChange={(e) => {
                                    setFeedbackPending(e.target.checked);
                                    if (e.target.checked && stage === "REJECTED") {
                                      setStage("IN_DISCUSSION");
                                    }
                                  }}
                                  className="accent-amber-600"
                                />
                                Landlord Feedback Pending (Keep Under Discussion)
                              </label>
                            </div>
                          </div>

                          {(stage === "REJECTED" || feedbackPending) && (
                            <div className="rounded-xl bg-red-50/70 border border-red-200 p-3 space-y-2">
                              <label className="block text-xs font-bold text-red-700">
                                Standardized Rejection / Pending Reason
                              </label>
                              <select
                                value={declineReasonChoice}
                                onChange={(e) => {
                                  setDeclineReasonChoice(e.target.value);
                                  if (e.target.value === "Landlord Feedback Pending") {
                                    setFeedbackPending(true);
                                    setStage("IN_DISCUSSION");
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl bg-white border border-red-200 text-xs font-bold"
                              >
                                <option value="">-- Select Rejection Reason --</option>
                                {REJECTION_REASONS.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-[#18181B] mb-1">
                        Description / Status Notes (Tracked by Admin) *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={
                          includeCall && callOutcome === "NOT_ATTENDED"
                            ? "e.g., Landlord did not pick up, will retry at 5 PM"
                            : "Enter discussion summary, approved rent terms, or rejection reason..."
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-xs font-medium text-[#18181B] focus:outline-none"
                      />
                    </div>

                    <button
                      disabled={saving}
                      type="submit"
                      className="w-full rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white py-3 px-4 text-xs font-extrabold transition disabled:opacity-60"
                    >
                      {saving
                        ? "Saving Status..."
                        : includeCall && callOutcome === "NOT_ATTENDED"
                        ? "Add Not-Attended Call Status"
                        : `Add Status Update (${stage.replace("_", " ")})`}
                    </button>
                    </form>
                  </div>
                )}
              </>
            );
            })()}
          </div>
        </div>
      )}

      {/* ==================== PAGE 3: BULK CALL SHEET UPLOAD (.XLSX / .CSV) ==================== */}
      {page === "call-sheet" && (
        <div className="space-y-5">
          <input
            ref={callFileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleCallFileChange}
            className="hidden"
          />

          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                  Bulk Call Log Import
                </span>
                <h2 className="text-lg font-extrabold text-[#18181B] mt-0.5">
                  Upload Your Call Log Sheet (.XLSX / .CSV)
                </h2>
                <p className="text-xs text-[#52525B] mt-1">
                  Instead of logging each phone call manually, upload an Excel or
                  CSV sheet with Store ID, Phone, Direction, Outcome, Duration,
                  Stage, Proposed Rent, and Notes.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadCallTemplate}
                  className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] hover:bg-[#F3F4F6] text-[#18181B] px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#F15A24]" />
                  Download Sample Call Sheet
                </button>
                <button
                  type="button"
                  onClick={() => callFileInputRef.current?.click()}
                  className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Choose Call Sheet File
                </button>
              </div>
            </div>

            {callImportMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{callImportMsg}</span>
              </div>
            )}

            {callImportErr && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{callImportErr}</span>
              </div>
            )}

            {/* Supported columns reference */}
            <div className="rounded-xl bg-[#F8F9FB] border border-[#E5E7EB] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
              <div>
                <strong className="text-[#18181B] block">Store ID *</strong>
                <span className="text-[#52525B]">Matches your assigned stores</span>
              </div>
              <div>
                <strong className="text-[#18181B] block">
                  Direction &amp; Outcome
                </strong>
                <span className="text-[#52525B]">
                  OUTGOING / INCOMING, ATTENDED / NOT_ATTENDED
                </span>
              </div>
              <div>
                <strong className="text-[#18181B] block">
                  Talk Minutes &amp; Rent
                </strong>
                <span className="text-[#52525B]">
                  Minutes talked, Proposed/Approved Rent
                </span>
              </div>
              <div>
                <strong className="text-[#18181B] block">Stage &amp; Notes</strong>
                <span className="text-[#52525B]">
                  IN_DISCUSSION, APPROVED, or REJECTED
                </span>
              </div>
            </div>
          </div>

          {callPreviewRows.length > 0 && (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-[#18181B]">
                    Previewing {callPreviewRows.length} rows from{" "}
                    <span className="text-[#F15A24]">{callFileName}</span>
                  </div>
                  <div className="text-[11px] text-[#52525B]">
                    Only rows matching your <strong>Active</strong> assigned
                    stores will be imported.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCallPreviewRows([])}
                    className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-xs font-bold text-[#52525B]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importingCalls}
                    onClick={handleConfirmCallImport}
                    className="px-4 py-2 rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white text-xs font-bold disabled:opacity-60"
                  >
                    {importingCalls
                      ? "Uploading Call Logs..."
                      : `Upload ${callPreviewRows.filter((r) => r.validStatus === "READY").length} Valid Calls to Database`}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F3F4F6] text-[#52525B] uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Store ID</th>
                      <th className="p-2.5">Phone</th>
                      <th className="p-2.5">Call</th>
                      <th className="p-2.5">Duration</th>
                      <th className="p-2.5">Stage / Rent</th>
                      <th className="p-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {callPreviewRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#F8F9FB]">
                        <td className="p-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              row.validStatus === "READY"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {row.validStatus === "READY"
                              ? "Ready"
                              : row.validStatus === "LOCKED"
                              ? "Locked"
                              : "Unassigned"}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono font-bold text-[#F15A24]">
                          {row.propertyCode}
                        </td>
                        <td className="p-2.5 font-mono">{row.phoneNumber || "—"}</td>
                        <td className="p-2.5">
                          {row.direction} • {row.outcome.replace("_", " ")}
                        </td>
                        <td className="p-2.5 font-mono">
                          {row.outcome === "ATTENDED"
                            ? formatDuration(row.durationSeconds)
                            : "—"}
                        </td>
                        <td className="p-2.5">
                          {row.stage || "—"}
                          {row.agreedRent
                            ? ` (₹${row.agreedRent.toLocaleString("en-IN")})`
                            : ""}
                        </td>
                        <td className="p-2.5 text-[#52525B] max-w-[220px] truncate">
                          {row.notes || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== PAGE 4: CALL & AUDIT HISTORY ==================== */}
      {page === "history" && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#18181B] flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-[#F15A24]" />
                  My Call History ({filteredHistoryCalls.length})
                </h2>
                <p className="text-xs text-[#52525B]">
                  Includes both manual call updates and uploaded call sheets
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportMyCalls}
                className="rounded-xl bg-[#18181B] hover:bg-black text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 self-start"
              >
                <Download className="w-3.5 h-3.5" />
                Export Call Logs (.xlsx)
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search by Store ID, Phone, or Notes..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F3F4F6] text-xs font-medium text-[#18181B] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["ALL", "All"],
                    ["ATTENDED", "Attended"],
                    ["NOT_ATTENDED", "Missed"],
                    ["OUTGOING", "Outgoing"],
                    ["INCOMING", "Incoming"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setHistoryFilter(k)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      historyFilter === k
                        ? "bg-[#F15A24] text-white border-[#F15A24]"
                        : "bg-white text-[#52525B] border-[#E5E7EB]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistoryCalls.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#52525B]">
                No call logs recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F3F4F6] text-[#52525B] uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Store</th>
                      <th className="p-3">Phone</th>
                      <th className="p-3">Direction &amp; Outcome</th>
                      <th className="p-3">Duration</th>
                      <th className="p-3">Notes</th>
                      <th className="p-3">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {filteredHistoryCalls.map((l) => (
                      <tr key={l.id} className="hover:bg-[#F8F9FB]">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#F15A24]">
                            {l.propertyCode}
                          </div>
                          <div className="text-[11px] text-[#52525B]">
                            {l.clientName}
                          </div>
                        </td>
                        <td className="p-3 font-mono">{l.phoneNumber}</td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-[#18181B] text-white">
                              {l.direction}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                l.outcome === "ATTENDED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {l.outcome.replace("_", " ")}
                            </span>
                            {l.resultingStage && (
                              <StatusBadge stage={l.resultingStage} />
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-mono font-bold">
                          {l.outcome === "ATTENDED"
                            ? formatDuration(l.durationSeconds)
                            : "—"}
                        </td>
                        <td className="p-3 text-[#52525B] max-w-[240px]">
                          {l.notes || "—"}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-gray-500">
                          {new Date(l.startedAt).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#18181B] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#F15A24]" />
              Store Status Audit Timeline ({metrics.allAudits.length})
            </h3>
            <div className="divide-y divide-[#F3F4F6] text-xs">
              {metrics.allAudits.slice(0, 30).map((a) => (
                <div
                  key={a.id}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <span className="font-mono font-bold text-[#F15A24] mr-2">
                      {a.propertyCode}
                    </span>
                    <span className="font-bold text-[#18181B]">{a.action}</span>{" "}
                    <span className="text-[#52525B]">— {a.detail}</span>
                  </div>
                  <span className="font-mono text-[10px] text-gray-500 shrink-0">
                    {new Date(a.timestamp).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {agreementCase && (
        <AgreementDraftModal
          siteCase={agreementCase}
          role="VENDOR"
          onClose={() => setAgreementCase(null)}
          onSaved={async () => {
            await onRefresh();
            showToast("Agreement & Addendum draft submitted for Admin approval.");
          }}
        />
      )}

      <PdfPreviewModal
        url={pdfPreview?.url ?? null}
        title={pdfPreview?.title}
        onClose={() => setPdfPreview(null)}
      />
    </div>
  );
}
