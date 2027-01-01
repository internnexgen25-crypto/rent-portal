"use client";

import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import {
  DocumentType,
  NegotiationCase,
  SiteDocumentItem,
  UserRole,
} from "@/types/portal";
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_TYPES,
  LEASE_RENEWAL_STEPS,
  REJECTION_REASONS,
  RENT_NEGOTIATION_STEPS,
} from "@/lib/constants";
import { CaseTrackBadge, StatusBadge } from "./StatusBadge";
import { ZomatoSiteTracker } from "./PortalCharts";
import PdfPreviewModal from "./PdfPreviewModal";

interface SiteDetailViewProps {
  siteCase: NegotiationCase;
  role: UserRole;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenAgreementModal: (c: NegotiationCase) => void;
  onOpenInspectEdit?: (c: NegotiationCase) => void;
}

function fmtDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function SiteDetailView({
  siteCase: c,
  role,
  onBack,
  onRefresh,
  onOpenAgreementModal,
  onOpenInspectEdit,
}: SiteDetailViewProps) {
  const isClient = role === "CLIENT";
  const isAdmin = role === "ADMIN";
  const [subTab, setSubTab] = useState<
    "overview" | "workflow" | "savings" | "documents" | "vendor" | "timeline"
  >("overview");

  // Reopen state
  const [showReopen, setShowReopen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);

  // Client Remark state
  const [clientRemark, setClientRemark] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);

  // Document Upload & In-Browser Preview state
  const fileRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<DocumentType>("SUPPORTING_DOC");
  const [docTitle, setDocTitle] = useState("");
  const [docRemarks, setDocRemarks] = useState("");
  const [docSection, setDocSection] = useState<"ATTACH" | "REFERENCE">("ATTACH");
  const [docFilter, setDocFilter] = useState<"ALL" | "ATTACH" | "REFERENCE">("ALL");
  const [docClientVisible, setDocClientVisible] = useState(true);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; title: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const s = c.savings;
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";
  const steps = isRenewal ? LEASE_RENEWAL_STEPS : RENT_NEGOTIATION_STEPS;

  // Calculate active milestone step index for interactive workflow stepper
  const completedStepIdx = (() => {
    const isExec =
      c.agreementStatus === "EXECUTED" || c.agreementStatus === "APPROVED_SENT";
    if (c.billId) return steps.length - 1;
    if (isExec && s?.isEffectiveNow) return steps.length - 2;
    if (isExec) return isRenewal ? 11 : 12;
    if (c.agreementStatus === "CLIENT_APPROVED") return isRenewal ? 9 : 10;
    if (
      c.agreementStatus === "SENT_TO_CLIENT" ||
      c.agreementStatus === "UNDER_CLIENT_REVIEW"
    ) {
      return isRenewal ? 7 : 9;
    }
    if (c.agreementStatus !== "NONE") return isRenewal ? 6 : 8;
    if (c.stage === "APPROVED") return isRenewal ? 5 : 7;
    if (c.proposedRent || c.agreedRent) return isRenewal ? 4 : 5;
    if (c.stage === "IN_DISCUSSION") return 3;
    if (c.vendorAssignedAt) return 2;
    return 1;
  })();

  const handleReopenSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenReason.trim()) return;
    setActionError(null);
    setReopening(true);
    try {
      const res = await fetch(`/api/cases/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reopenReason: reopenReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "Could not reopen rejected site.");
        return;
      }
      setShowReopen(false);
      setReopenReason("");
      setActionMsg("Rejected site reopened cleanly (history preserved).");
      await onRefresh();
    } finally {
      setReopening(false);
    }
  };

  const handleAddClientRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientRemark.trim()) return;
    setSavingRemark(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/cases/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: clientRemark.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "Could not save remark.");
        return;
      }
      setClientRemark("");
      setActionMsg("Remark added to site timeline.");
      await onRefresh();
    } finally {
      setSavingRemark(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    setUploadingDoc(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const rawRem = docRemarks.trim();
      const taggedRemarks =
        docSection === "REFERENCE"
          ? `[REF]${rawRem ? " " + rawRem : ""}`
          : rawRem;
      const res = await fetch(`/api/cases/${c.id}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType,
          title: docTitle.trim() || file.name,
          fileName: file.name,
          mimeType: file.type || "application/pdf",
          dataBase64: base64,
          isClientVisible: docClientVisible,
          remarks: taggedRemarks,
          markExecuted:
            isAdmin &&
            docSection === "ATTACH" &&
            (docType === "EXECUTED_AGREEMENT" || docType === "EXECUTED_ADDENDUM"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "Document upload failed.");
        return;
      }
      setDocTitle("");
      setDocRemarks("");
      setActionMsg(`Uploaded ${file.name} (v${data.document.version}).`);
      await onRefresh();
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const res = await fetch(`/api/cases/${c.id}/documents/${docId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setActionMsg("Document removed.");
      await onRefresh();
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Breadcrumb & Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl bg-white border border-[#E5E7EB] hover:border-[#121214] px-3 py-2 text-xs font-bold text-[#121214] inline-flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sites
          </button>
          <div className="text-xs font-semibold text-[#52525B]">
            Sites /{" "}
            <span className="font-mono font-bold text-[#121214]">
              {c.propertyCode}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                url: `/api/contracts/${c.id}/pdf`,
                title: `${c.propertyCode} — Site Summary PDF`,
              })
            }
            className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview Summary
          </button>
          <a
            href={`/api/contracts/${c.id}/pdf?download=1`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-white border border-[#E5E7EB] hover:border-[#FF5800] text-[#121214] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#FF5800]" />
            Summary PDF
          </a>
          {(c.agreementStatus !== "NONE" || isAdmin) && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPdfPreview({
                    url: `/api/cases/${c.id}/agreement/pdf`,
                    title: `${c.propertyCode} — Legal Agreement PDF`,
                  })
                }
                className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Legal PDF
              </button>
              <a
                href={`/api/cases/${c.id}/agreement/pdf?download=1`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-white border border-[#E5E7EB] hover:border-[#121214] text-[#121214] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#FF5800]" />
                Legal PDF
              </a>
              <a
                href={`/api/cases/${c.id}/agreement/docx`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                Word (.docx)
              </a>
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenAgreementModal(c)}
            className="rounded-xl bg-[#121214] hover:bg-[#FF5800] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Agreement Center ({DOCUMENT_STATUS_LABELS[c.agreementStatus] || c.agreementStatus})
          </button>
          {isAdmin && onOpenInspectEdit && (
            <button
              type="button"
              onClick={() => onOpenInspectEdit(c)}
              className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold"
            >
              Update Stage / Terms
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700">
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-700">
          {actionMsg}
        </div>
      )}

      {/* Hero Site Identity Header Card */}
      <div className="rounded-2xl bg-[#121214] text-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[#FF5800] px-2.5 py-1 font-mono text-xs font-extrabold">
                {c.propertyCode}
              </span>
              <StatusBadge stage={c.stage} clientMode={isClient} />
              <CaseTrackBadge track={c.caseTrack} daysToExpiry={c.daysToExpiry} />
              <span className="rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold">
                Doc: {DOCUMENT_STATUS_LABELS[c.agreementStatus] || c.agreementStatus}
              </span>
              {c.reopenCount > 0 && (
                <span className="rounded-full bg-amber-500/25 text-[#FFAC80] px-2.5 py-0.5 text-[10px] font-bold">
                  Reopened ×{c.reopenCount}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold">{c.clientName}</h1>
            <p className="text-xs text-white/80">
              {c.propertyAddress}
              {c.city ? `, ${c.city}` : ""}
              {c.state ? `, ${c.state}` : ""}
              {c.pincode ? ` - ${c.pincode}` : ""}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="rounded-xl bg-white/10 p-3">
              <div className="text-[10px] uppercase text-[#FFAC80] font-bold">
                Existing Rent
              </div>
              <div className="text-lg font-extrabold tabular-nums">
                ₹{c.currentRent.toLocaleString("en-IN")}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 p-3">
              <div className="text-[10px] uppercase text-[#FFAC80] font-bold">
                {c.stage === "APPROVED" ? "Revised Rent" : "Proposed / Target"}
              </div>
              <div className="text-lg font-extrabold tabular-nums">
                ₹{(s?.oneMonthRevisedRent ?? c.targetRent).toLocaleString("en-IN")}
              </div>
            </div>
            <div
              className={`rounded-xl p-3 border ${
                s && s.oneMonthRevisedRent > s.oneMonthExistingRent && s.monthlySavings === 0
                  ? "bg-amber-500/20 border-amber-400/50"
                  : s && s.oneMonthRevisedRent === s.oneMonthExistingRent && c.stage === "APPROVED"
                  ? "bg-blue-500/20 border-blue-400/50"
                  : "bg-emerald-600/30 border-emerald-400/40"
              }`}
            >
              {s && s.oneMonthRevisedRent > s.oneMonthExistingRent && s.monthlySavings === 0 ? (
                <>
                  <div className="text-[10px] uppercase text-amber-300 font-bold">
                    Renewal Escalation (+
                    {(
                      ((s.oneMonthRevisedRent - s.oneMonthExistingRent) /
                        Math.max(1, s.oneMonthExistingRent)) *
                      100
                    ).toFixed(1)}
                    %)
                  </div>
                  <div className="text-lg font-extrabold text-amber-200 tabular-nums">
                    +₹{(s.oneMonthRevisedRent - s.oneMonthExistingRent).toLocaleString("en-IN")}/mo
                  </div>
                  <div className="text-[10px] text-amber-100/80">
                    {s.remainingLeaseMonths}m Term: ₹
                    {(s.oneMonthRevisedRent * s.remainingLeaseMonths).toLocaleString("en-IN")}
                  </div>
                </>
              ) : s && s.oneMonthRevisedRent === s.oneMonthExistingRent && c.stage === "APPROVED" ? (
                <>
                  <div className="text-[10px] uppercase text-blue-300 font-bold">
                    Flat Renewal (0% Hike)
                  </div>
                  <div className="text-lg font-extrabold text-blue-200 tabular-nums">
                    Same Rent
                  </div>
                  <div className="text-[10px] text-blue-100/80">
                    {s.remainingLeaseMonths}m Term Preserved
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[10px] uppercase text-emerald-300 font-bold">
                    Lease-Left Saving ({s?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36}m)
                  </div>
                  <div className="text-lg font-extrabold text-emerald-300 tabular-nums">
                    ₹
                    {(
                      (s?.remainingLeaseSavings || s?.projectedRemainingLeaseSavings) ??
                      0
                    ).toLocaleString("en-IN")}
                  </div>
                </>
              )}
            </div>
            <div className="rounded-xl bg-[#FF5800]/25 border border-[#FF5800] p-3">
              <div className="text-[10px] uppercase text-[#FFAC80] font-bold">
                Portal Assigned
              </div>
              <div className="text-sm font-extrabold tabular-nums mt-0.5">
                {fmtDate(c.portalAssignedAt)}
              </div>
              <div className="text-[10px] text-white/75">
                {s?.daysSincePortalAssignment ?? 0}d in portal
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Milestone & Savings Workflow Tracker for ALL Roles */}
      <ZomatoSiteTracker
        siteCase={c}
        onReviewAgreement={onOpenAgreementModal}
        role={role}
      />

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-2xl p-1.5">
        {(
          isClient
            ? ([
                ["overview", "Site & Dates Overview"],
                ["savings", "Savings & Billing"],
                ["documents", `Agreements & Docs (${(c.documents?.length ?? 0) + (c.agreementVersions?.length ?? 0)})`],
              ] as const)
            : ([
                ["overview", "Site & Dates Overview"],
                ["workflow", `${isRenewal ? "Lease Renewal (13-Step)" : "Rent Negotiation (15-Step)"}`],
                ["savings", "Lease-Left & Realized Savings"],
                ["documents", `Agreements & Docs (${(c.documents?.length ?? 0) + (c.agreementVersions?.length ?? 0)})`],
                ["vendor", `Vendor History (${c.vendorHistory?.length ?? 0})`],
                ["timeline", `Activity Timeline (${c.auditTrail.length})`],
              ] as const)
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key as typeof subTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              subTab === key
                ? "bg-[#FF5800] text-white"
                : "text-[#424242] hover:text-[#121214] hover:bg-[#F4F5F7]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: SITE DETAILS & SEPARATE DATES */}
      {subTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-4">
            <h2 className="text-sm font-extrabold text-[#121214] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#FF5800]" />
              Complete Site, Lease &amp; Landlord Profile
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {!isClient && (
                <div>
                  <span className="text-gray-500 block">Client Organization</span>
                  <strong className="text-[#121214]">
                    {c.clientAccount?.name || "Admin Direct"}
                  </strong>
                </div>
              )}
              <div>
                <span className="text-gray-500 block">Premises / Area</span>
                <strong className="text-[#121214]">
                  {c.premisesType} {c.carpetAreaSqFt ? `(${c.carpetAreaSqFt} sq.ft.)` : ""}
                </strong>
              </div>
              <div>
                <span className="text-gray-500 block">Landlord Name</span>
                <strong className="text-[#121214]">{c.landlordName || "—"}</strong>
              </div>
              <div>
                <span className="text-gray-500 block">Landlord Contact</span>
                <strong className="font-mono text-[#121214]">
                  {isClient && c.stage !== "APPROVED" ? "Confidential (Desk Active)" : c.landlordPhone || "—"}
                </strong>
              </div>
              <div>
                <span className="text-gray-500 block">Existing Lease Start</span>
                <strong className="text-[#121214]">{c.liveDate || "—"}</strong>
              </div>
              <div>
                <span className="text-gray-500 block">Existing Lease Expiry</span>
                <strong className="text-[#121214]">{c.leaseEndDate || "—"}</strong>
              </div>
              <div>
                <span className="text-gray-500 block">Lease Duration / Remaining</span>
                <strong className="text-[#121214]">
                  {s?.leaseDurationMonths ?? c.leaseTermMonths}m ({s?.remainingLeaseMonths ?? 0}m left)
                </strong>
              </div>
              <div>
                <span className="text-gray-500 block">Escalation Schedule</span>
                <strong className="text-[#121214]">{c.escalationRule || "Standard / None"}</strong>
              </div>
              <div>
                <span className="text-gray-500 block">Revised Rent Effective From</span>
                <strong className="text-[#FF5800]">
                  {c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Pending Approval"}
                </strong>
              </div>
            </div>

            {/* Rejected Section + Reopen Flow */}
            {c.stage === "REJECTED" && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-red-800">
                    Confirmed Rejection — Reason: {c.declineReason || REJECTION_REASONS[0]}
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowReopen((v) => !v)}
                      className="rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reopen Rejected Site
                    </button>
                  )}
                </div>
                <p className="text-[#121214]">{c.description || "No additional remarks."}</p>
                {showReopen && (
                  <form onSubmit={handleReopenSite} className="pt-2 flex flex-col sm:flex-row gap-2">
                    <input
                      required
                      value={reopenReason}
                      onChange={(e) => setReopenReason(e.target.value)}
                      placeholder="Mandatory reason to reopen (prior rejection history will be preserved)..."
                      className="flex-1 rounded-lg bg-white border border-red-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      disabled={reopening}
                      type="submit"
                      className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-xs font-bold"
                    >
                      {reopening ? "Reopening..." : "Confirm Reopen"}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Client Remarks Form */}
            {isClient && (
              <form onSubmit={handleAddClientRemark} className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3.5 space-y-2">
                <label className="text-xs font-bold text-[#121214] block">
                  Add Client Remark / Feedback
                </label>
                <div className="flex gap-2">
                  <input
                    value={clientRemark}
                    onChange={(e) => setClientRemark(e.target.value)}
                    placeholder="Provide remarks or renewal preferences for Rental Portal..."
                    className="flex-1 rounded-lg bg-white border border-[#E5E7EB] px-3 py-2 text-xs"
                  />
                  <button
                    disabled={savingRemark}
                    type="submit"
                    className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                    Submit
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right 5 Cols: Immutable Milestone Dates Matrix */}
          <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-[#121214] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#FF5800]" />
              {isClient ? "Site Milestone Summary" : "Audited Milestone Dates (Separated)"}
            </h2>
            <div className="divide-y divide-[#F4F5F7] text-xs">
              {(isClient
                ? [
                    ["Site Given to Rental Portal", fmtDateTime(c.portalAssignedAt), true],
                    ["Negotiation Status", c.stage === "APPROVED" ? "Rent Approved" : c.stage === "REJECTED" ? "Rejected" : "Negotiation Underway", false],
                    ["Total Lease Duration", `${s?.leaseDurationMonths ?? c.leaseTermMonths} Months (${s?.remainingLeaseMonths ?? 0}m remaining)`, false],
                    ["Approved / Finalized Date", fmtDateTime(c.negotiationCompletedAt || c.approvedAt), false],
                    ["Negotiated Rent Effective Month", c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Upon Approval", true],
                    ["Agreement Client Approval Date", fmtDateTime(c.clientApprovedAt), false],
                    ["Agreement Executed Date", fmtDateTime(c.agreementExecutedAt), false],
                  ]
                : [
                    ["Assigned to Rental Portal Date", fmtDateTime(c.portalAssignedAt), true],
                    ["Original Vendor Assigned Date", fmtDateTime(c.originalVendorAssignedAt), false],
                    ["Latest Vendor Assignment Date", fmtDateTime(c.vendorAssignedAt), false],
                    ["First Landlord Contact Date", fmtDateTime(c.firstLandlordContactAt), false],
                    ["Last Follow-Up Date", fmtDateTime(c.lastFollowUpAt), false],
                    ["Next Scheduled Follow-Up", fmtDate(c.nextFollowUpAt), false],
                    ["Landlord Acceptance / Response Date", fmtDateTime(c.landlordAcceptedAt || c.landlordResponseAt), false],
                    ["Negotiation Completion Date", fmtDateTime(c.negotiationCompletedAt || c.approvedAt), false],
                    ["Client Approval Date", fmtDateTime(c.clientApprovedAt), false],
                    ["Agreement Execution Date", fmtDateTime(c.agreementExecutedAt), false],
                    ["Revised Rent Effective Date", c.revisedRentEffectiveDate || "Not Set", true],
                  ]
              ).map(([lbl, val, hi]) => (
                <div key={String(lbl)} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-[#52525B] font-semibold">{lbl}</span>
                  <span className={`font-mono font-bold ${hi ? "text-[#FF5800]" : "text-[#121214]"}`}>
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEDICATED LEASE RENEWAL / RENT NEGOTIATION WORKFLOW STEPPER */}
      {subTab === "workflow" && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#121214]">
                {isRenewal ? "Lease Renewal Workflow (13 Stages)" : "Rent Negotiation Workflow (15 Stages)"}
              </h2>
              <p className="text-xs text-[#52525B]">
                {isRenewal
                  ? "Supports full Lease Renewal even when rent remains unchanged (0% false savings)."
                  : "Tracks negotiation through Agreement Draft, Client Approval, Execution, Savings & Billing."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAgreementModal(c)}
              className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold"
            >
              Open Agreement Workflow
            </button>
          </div>

          {/* Workflow Completion & Live Savings Strip */}
          {(() => {
            const pctDone = Math.min(
              100,
              Math.round(((completedStepIdx + 1) / Math.max(1, steps.length)) * 100)
            );
            const wfMonthly = s ? (c.stage === "APPROVED" ? s.monthlySavings : s.projectedMonthlySavings) : 0;
            const wfAnnual = wfMonthly * 12;
            const wfRemMonths = s?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
            const wfLeaseLeft = s
              ? c.stage === "APPROVED"
                ? s.remainingLeaseSavings
                : s.projectedRemainingLeaseSavings
              : wfMonthly * wfRemMonths;
            const wfRevised = s?.oneMonthRevisedRent ?? c.agreedRent ?? c.targetRent;
            const wfIsEsc =
              Boolean(s) && wfRevised > c.currentRent && wfMonthly === 0;
            const wfIsFlat =
              Boolean(s) &&
              wfRevised === c.currentRent &&
              c.stage === "APPROVED" &&
              wfMonthly === 0;
            const wfEscPct =
              c.currentRent > 0
                ? Number((((wfRevised - c.currentRent) / c.currentRent) * 100).toFixed(1))
                : 0;
            return (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#121214]">
                      Step {Math.min(completedStepIdx + 1, steps.length)} of {steps.length} •{" "}
                      <span className="text-[#FF5800]">
                        {steps[Math.min(completedStepIdx, steps.length - 1)]}
                      </span>
                    </span>
                    <span className="rounded-full bg-[#FFF3ED] border border-[#FF5800]/30 px-2.5 py-0.5 text-[11px] font-extrabold text-[#FF5800] tabular-nums">
                      {pctDone}% Complete
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-gray-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FF5800] to-emerald-500 transition-all duration-500"
                      style={{ width: `${pctDone}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-white border border-[#E5E7EB] p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                      1. Existing Rent
                    </div>
                    <div className="text-lg font-extrabold text-[#121214] tabular-nums mt-0.5">
                      ₹{c.currentRent.toLocaleString("en-IN")}/mo
                    </div>
                    <div className="text-[10.5px] text-[#52525B]">
                      Lease: {s?.leaseDurationMonths ?? c.leaseTermMonths ?? 36}m ({wfRemMonths}m Left)
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-[#E5E7EB] p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                      2. {c.stage === "APPROVED" ? "Approved / Revised Rent" : "Target / Offer Rent"}
                    </div>
                    <div
                      className={`text-lg font-extrabold tabular-nums mt-0.5 ${
                        wfIsEsc ? "text-amber-700" : "text-[#121214]"
                      }`}
                    >
                      ₹{wfRevised.toLocaleString("en-IN")}/mo
                    </div>
                    <div className="text-[10.5px] text-[#52525B]">
                      Effective: {c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Upon Approval"}
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border p-3.5 ${
                      wfIsEsc
                        ? "bg-amber-50 border-amber-200"
                        : wfIsFlat
                        ? "bg-blue-50 border-blue-200"
                        : "bg-emerald-50 border-emerald-200"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        wfIsEsc
                          ? "text-amber-800"
                          : wfIsFlat
                          ? "text-blue-800"
                          : "text-emerald-800"
                      }`}
                    >
                      3. {wfIsEsc ? "Escalation Rate" : wfIsFlat ? "Renewal Terms" : c.stage === "APPROVED" ? "Monthly Saving" : "Projected Saving"}
                    </div>
                    <div
                      className={`text-lg font-extrabold tabular-nums mt-0.5 ${
                        wfIsEsc
                          ? "text-amber-700"
                          : wfIsFlat
                          ? "text-blue-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {wfIsEsc
                        ? `+${wfEscPct}% (+₹${(wfRevised - c.currentRent).toLocaleString("en-IN")}/mo)`
                        : wfIsFlat
                        ? "0% Hike"
                        : `₹${wfMonthly.toLocaleString("en-IN")}/mo`}
                    </div>
                    <div className="text-[10.5px] font-semibold text-[#424242] tabular-nums">
                      {wfIsEsc
                        ? `Annualized: ₹${(wfRevised * 12).toLocaleString("en-IN")}/yr`
                        : wfIsFlat
                        ? "Unchanged base rent"
                        : `Annual: ₹${wfAnnual.toLocaleString("en-IN")}/yr`}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#121214] text-white p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
                      4. {wfIsEsc || wfIsFlat ? `${wfRemMonths}m Lease Commitment` : `Total Saving (${wfRemMonths}m Left)`}
                    </div>
                    <div className="text-lg font-extrabold tabular-nums mt-0.5 text-white">
                      ₹
                      {(wfIsEsc || wfIsFlat
                        ? wfRevised * wfRemMonths
                        : wfLeaseLeft
                      ).toLocaleString("en-IN")}
                    </div>
                    <div className="text-[10.5px] text-white/75">
                      {role === "VENDOR"
                        ? `Vendor Payout (3m): ₹${(wfMonthly * 3).toLocaleString("en-IN")}`
                        : s?.isEffectiveNow && wfMonthly > 0
                        ? `Realized: ₹${s.realizedSavingsToDate.toLocaleString("en-IN")}`
                        : c.stage === "APPROVED" && wfMonthly > 0
                        ? `Billing Basis (6m): ₹${(wfMonthly * 6).toLocaleString("en-IN")}`
                        : `${wfRemMonths}m remaining lease horizon`}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {steps.map((stepTitle, idx) => {
              const done = idx < completedStepIdx;
              const current = idx === completedStepIdx;
              return (
                <div
                  key={stepTitle}
                  className={`rounded-xl border p-3 flex items-center gap-3 text-xs ${
                    done
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : current
                      ? "bg-[#FFF3ED] border-[#FF5800] text-[#121214]"
                      : "bg-[#F8F9FA] border-[#E5E7EB] text-gray-500"
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                      done
                        ? "bg-emerald-600 text-white"
                        : current
                        ? "bg-[#FF5800] text-white"
                        : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                  <span className="font-bold">{stepTitle}</span>
                </div>
              );
            })}
          </div>

          {c.renewals && c.renewals.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#424242]">
                Preserved Lease Renewal Cycle History
              </h3>
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden text-xs">
                {c.renewals.map((rn) => (
                  <div key={rn.id} className="p-3 bg-[#F8F9FA] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-extrabold text-[#121214]">
                        Cycle #{rn.renewalCycle} • {rn.status.replace(/_/g, " ")}
                      </span>
                      <div className="text-[11px] text-[#52525B]">
                        Previous: {rn.previousStartDate || "—"} to {rn.previousEndDate || "—"} (₹
                        {rn.previousRent.toLocaleString("en-IN")}) → New: {rn.newStartDate || "—"} (₹
                        {rn.renewedRent.toLocaleString("en-IN")})
                      </div>
                    </div>
                    {rn.rentUnchanged && (
                      <span className="rounded-full bg-blue-100 text-blue-800 px-2.5 py-0.5 text-[10px] font-bold">
                        Rent Unchanged Renewal
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMPLETE SAVINGS & RENEWAL ENGINE BREAKDOWN */}
      {subTab === "savings" && s && (() => {
        const monthlyDiff = s.oneMonthRevisedRent - s.oneMonthExistingRent;
        const isEscalatedRenewal =
          monthlyDiff > 0 && s.monthlySavings === 0 && s.projectedMonthlySavings === 0;
        const isFlatRenewal =
          monthlyDiff === 0 &&
          c.stage === "APPROVED" &&
          s.monthlySavings === 0;
        const escalationPct = Number(
          (
            (Math.max(0, monthlyDiff) / Math.max(1, s.oneMonthExistingRent)) *
            100
          ).toFixed(1)
        );
        const totalTermExisting = s.oneMonthExistingRent * s.remainingLeaseMonths;
        const totalTermRevised = s.oneMonthRevisedRent * s.remainingLeaseMonths;
        const totalTermEscalationDelta = totalTermRevised - totalTermExisting;
        const maxBarRent = Math.max(
          s.oneMonthExistingRent,
          s.oneMonthRevisedRent,
          1
        );
        const displayMonthlySaving =
          c.stage === "APPROVED" ? s.monthlySavings : s.projectedMonthlySavings;
        const displayLeaseLeftSaving =
          c.stage === "APPROVED"
            ? s.remainingLeaseSavings
            : s.projectedRemainingLeaseSavings;

        return (
        <div className="space-y-4">
          {/* Crisp Workflow Savings Formula Flow Banner */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#52525B] mb-2.5">
              Rent Savings Calculation Flow
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-center">
              <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-2.5">
                <div className="text-[10px] font-bold text-[#52525B]">Existing Rent</div>
                <div className="font-extrabold text-[#121214] tabular-nums">
                  ₹{s.oneMonthExistingRent.toLocaleString("en-IN")}/mo
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-2.5">
                <div className="text-[10px] font-bold text-[#52525B]">
                  {isEscalatedRenewal ? "Renewed Rent" : c.stage === "APPROVED" ? "Revised Rent" : "Target Rent"}
                </div>
                <div className={`font-extrabold tabular-nums ${isEscalatedRenewal ? "text-amber-700" : "text-[#FF5800]"}`}>
                  ₹{s.oneMonthRevisedRent.toLocaleString("en-IN")}/mo
                </div>
              </div>
              <div className={`rounded-xl border p-2.5 ${isEscalatedRenewal ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
                <div className={`text-[10px] font-bold ${isEscalatedRenewal ? "text-amber-800" : "text-emerald-800"}`}>
                  {isEscalatedRenewal ? "Monthly Hike" : c.stage === "APPROVED" ? "Monthly Saving" : "Proj. Monthly"}
                </div>
                <div className={`font-extrabold tabular-nums ${isEscalatedRenewal ? "text-amber-700" : "text-emerald-700"}`}>
                  {isEscalatedRenewal
                    ? `+₹${monthlyDiff.toLocaleString("en-IN")}/mo`
                    : `₹${displayMonthlySaving.toLocaleString("en-IN")}/mo`}
                </div>
              </div>
              <div className={`rounded-xl border p-2.5 ${isEscalatedRenewal ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
                <div className={`text-[10px] font-bold ${isEscalatedRenewal ? "text-amber-800" : "text-emerald-800"}`}>
                  {s.remainingLeaseMonths}m Lease Left
                </div>
                <div className={`font-extrabold tabular-nums ${isEscalatedRenewal ? "text-amber-700" : "text-emerald-700"}`}>
                  {isEscalatedRenewal
                    ? `+₹${totalTermEscalationDelta.toLocaleString("en-IN")}`
                    : `₹${displayLeaseLeftSaving.toLocaleString("en-IN")}`}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#121214] text-white p-2.5">
                <div className="text-[10px] font-bold text-[#FFAC80]">
                  {role === "VENDOR" ? "Vendor Payout (3m)" : "Realized To Date"}
                </div>
                <div className="font-extrabold tabular-nums">
                  ₹
                  {(role === "VENDOR"
                    ? s.monthlySavings * 3
                    : s.realizedSavingsToDate
                  ).toLocaleString("en-IN")}
                </div>
              </div>
            </div>
          </div>
          {isEscalatedRenewal ? (
            <>
              {/* Attractive Escalated Renewal KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200 p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Renewal Escalation Rate
                  </div>
                  <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
                    +{escalationPct}%
                  </div>
                  <div className="text-xs font-semibold text-amber-900/80 mt-0.5 tabular-nums">
                    +₹{monthlyDiff.toLocaleString("en-IN")}/mo vs ₹
                    {s.oneMonthExistingRent.toLocaleString("en-IN")} prior
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    Annualized Renewed Rent
                  </div>
                  <div className="text-2xl font-extrabold text-[#121214] mt-1 tabular-nums">
                    ₹{(s.oneMonthRevisedRent * 12).toLocaleString("en-IN")}/yr
                  </div>
                  <div className="text-xs font-semibold text-[#52525B] mt-0.5 tabular-nums">
                    ₹{s.oneMonthRevisedRent.toLocaleString("en-IN")}/mo × 12 Months
                  </div>
                </div>

                <div className="rounded-2xl bg-[#121214] text-white p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
                    Total {s.remainingLeaseMonths}m Lease Commitment
                  </div>
                  <div className="text-2xl font-extrabold mt-1 tabular-nums">
                    ₹{totalTermRevised.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[11px] text-white/75 mt-0.5">
                    {c.revisedRentEffectiveDate || c.agreementEffectiveDate
                      ? `Effective from ${c.revisedRentEffectiveDate || c.agreementEffectiveDate}`
                      : `Covers full ${s.remainingLeaseMonths}-month renewal term`}
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-[#FF5800] to-[#E04E00] text-white p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                    Net {s.remainingLeaseMonths}m Escalation Delta
                  </div>
                  <div className="text-2xl font-extrabold mt-1 tabular-nums">
                    +₹{totalTermEscalationDelta.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[11px] text-white/90 mt-0.5">
                    Honest Escalation (+{escalationPct}%) • No False Savings
                  </div>
                </div>
              </div>

              {/* Visual Rent Progression Bar Card */}
              <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#121214]">
                      Escalated Lease Renewal Benchmark
                    </h3>
                    <p className="text-[11px] text-[#52525B]">
                      Renewal settled above prior expired base rent due to contractual escalation — no artificial rent-cut savings claimed.
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-800">
                    +{escalationPct}% Escalated Renewal
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="space-y-1">
                    <div className="flex justify-between font-semibold text-[#52525B]">
                      <span>Previous Expired Base Rent</span>
                      <span className="tabular-nums font-bold text-[#121214]">
                        ₹{s.oneMonthExistingRent.toLocaleString("en-IN")}/mo
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#F4F5F7] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-500 transition-all duration-500"
                        style={{ width: `${Math.round((s.oneMonthExistingRent / maxBarRent) * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between font-semibold text-amber-800">
                      <span>Renewed Monthly Rent (+{escalationPct}% Escalation)</span>
                      <span className="tabular-nums font-extrabold text-amber-900">
                        ₹{s.oneMonthRevisedRent.toLocaleString("en-IN")}/mo
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-amber-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FF5800] to-amber-500 transition-all duration-500"
                        style={{ width: `${Math.round((s.oneMonthRevisedRent / maxBarRent) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4">
                <div className="text-[10px] font-bold uppercase text-[#52525B]">
                  {isFlatRenewal ? "Renewal Status" : "Projected Monthly / Lease-Left"}
                </div>
                <div className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
                  {isFlatRenewal
                    ? "0% Hike"
                    : `₹${s.projectedMonthlySavings.toLocaleString("en-IN")}/mo`}
                </div>
                <div className="text-xs font-semibold text-[#52525B] mt-0.5">
                  {isFlatRenewal
                    ? "Renewed at unchanged rent"
                    : `${s.remainingLeaseMonths}m Left Proj: ₹${s.projectedRemainingLeaseSavings.toLocaleString("en-IN")}`}
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4">
                <div className="text-[10px] font-bold uppercase text-[#52525B]">
                  {isFlatRenewal ? "Annualized Renewed Rent" : "Approved Monthly / Annual Saving"}
                </div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                  {isFlatRenewal
                    ? `₹${(s.oneMonthRevisedRent * 12).toLocaleString("en-IN")}/yr`
                    : `₹${s.monthlySavings.toLocaleString("en-IN")}/mo`}
                </div>
                <div className="text-xs font-semibold text-[#52525B] mt-0.5">
                  {isFlatRenewal
                    ? `Same ₹${s.oneMonthRevisedRent.toLocaleString("en-IN")}/mo retained`
                    : `Annual: ₹${s.annualSavings.toLocaleString("en-IN")}`}
                </div>
              </div>

              <div className="rounded-xl bg-[#121214] text-white p-4">
                <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                  {isFlatRenewal
                    ? `New ${s.remainingLeaseMonths}m Commitment`
                    : role === "VENDOR"
                    ? "Monthly Saved Run-Rate"
                    : "Realized Savings To Date"}
                </div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums">
                  ₹
                  {(isFlatRenewal
                    ? totalTermRevised
                    : role === "VENDOR"
                    ? s.monthlySavings
                    : s.realizedSavingsToDate
                  ).toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-white/75 mt-0.5">
                  {isFlatRenewal
                    ? "Escalation avoided — flat renewal"
                    : role === "VENDOR"
                    ? "Verified monthly rent reduction on store"
                    : s.isEffectiveNow
                    ? `Accruing from ${c.revisedRentEffectiveDate || c.agreementEffectiveDate}`
                    : "Starts only from confirmed Revised Rent Effective Date"}
                </div>
              </div>

              <div className="rounded-xl bg-[#FF5800] text-white p-4">
                <div className="text-[10px] font-bold uppercase text-white/85">
                  {role === "VENDOR" ? "Vendor Payout Basis (3 Mos)" : "Billed Savings Fee Basis"}
                </div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums">
                  ₹{(role === "VENDOR" ? s.monthlySavings * 3 : s.billedSavingsBasis).toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-white/90 mt-0.5">
                  {role === "VENDOR"
                    ? "Vendor Fee = Monthly Rent Saved × 3 Months"
                    : "Default: Monthly Saving × 6 + ₹1,800 Legal"}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <h3 className="font-extrabold text-[#121214] uppercase tracking-wider text-[11px]">
                One Month &amp; Remaining Lease Comparison ({s.remainingLeaseMonths}m Left)
              </h3>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>1-Month Existing Rent:</span>
                <strong>₹{s.oneMonthExistingRent.toLocaleString("en-IN")}</strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>1-Month {isEscalatedRenewal ? "Renewed" : "Revised"} Rent:</span>
                <strong className={isEscalatedRenewal ? "text-amber-700" : ""}>
                  ₹{s.oneMonthRevisedRent.toLocaleString("en-IN")}
                </strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>Lease-Left Existing Rent ({s.remainingLeaseMonths}m):</span>
                <strong>₹{totalTermExisting.toLocaleString("en-IN")}</strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>Lease-Left {isEscalatedRenewal ? "Renewed" : "Revised"} Rent ({s.remainingLeaseMonths}m):</span>
                <strong className={isEscalatedRenewal ? "text-amber-700" : ""}>
                  ₹{totalTermRevised.toLocaleString("en-IN")}
                </strong>
              </div>
              {isEscalatedRenewal ? (
                <div className="flex justify-between py-2 bg-amber-50/80 px-3 rounded-xl border border-amber-200 text-amber-900 font-extrabold">
                  <span>
                    Renewal Escalation Delta ({s.remainingLeaseMonths}m × +₹
                    {monthlyDiff.toLocaleString("en-IN")}):
                  </span>
                  <span>
                    +₹{totalTermEscalationDelta.toLocaleString("en-IN")} (+{escalationPct}%)
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between py-1.5 bg-emerald-50/70 px-2.5 rounded-xl border border-emerald-200 text-emerald-800 font-extrabold">
                    <span>Total Remaining Lease Saving ({s.remainingLeaseMonths}m Left × ₹{s.monthlySavings.toLocaleString("en-IN")}):</span>
                    <span>₹{s.remainingLeaseSavings.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-emerald-700 font-bold">
                    <span>Projected Total ({s.remainingLeaseMonths}m Left):</span>
                    <span>₹{s.projectedRemainingLeaseSavings.toLocaleString("en-IN")}</span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="font-extrabold text-[#121214] uppercase tracking-wider text-[11px]">
                Lease Horizon &amp; Realization Rules
              </h3>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>Configured Lease Term:</span>
                <strong>{s.leaseDurationMonths} Months</strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>Remaining Lease Duration:</span>
                <strong>{s.remainingLeaseMonths} Months</strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>Partial-Month Proration:</span>
                <strong>{c.partialMonthProration ? "Enabled (Daily Exact)" : "Full Month Only"}</strong>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#F4F5F7]">
                <span>
                  {isEscalatedRenewal
                    ? `Renewal Escalation Summary (${s.leaseDurationMonths}m):`
                    : `Total Approved Term Saving (${s.leaseDurationMonths}m):`}
                </span>
                <strong className={isEscalatedRenewal ? "text-amber-700" : "text-emerald-700"}>
                  {isEscalatedRenewal
                    ? `+${escalationPct}% Escalation (₹0 Rent-Cut Claimed)`
                    : `₹${s.approvedSavingsTotal.toLocaleString("en-IN")}`}
                </strong>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* TAB 4: DOCUMENT & VERSIONING CENTER */}
      {subTab === "documents" && (
        <div className="space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
            onChange={handleUploadFile}
            className="hidden"
          />

          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#121214]">
                  Upload Lease / Addendum / Executed Legal PDF
                </h2>
                <p className="text-xs text-[#52525B]">
                  Supports Existing Lease, Drafts, Final Agreements, Executed Copies &amp; Supporting Documents (up to 6 MB).
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingDoc}
                onClick={() => fileRef.current?.click()}
                className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingDoc ? "Uploading..." : "Select & Upload PDF"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#121214]">Section:</span>
              <button
                type="button"
                onClick={() => setDocSection("ATTACH")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  docSection === "ATTACH"
                    ? "bg-[#FF5800] text-white"
                    : "bg-[#F4F5F7] text-[#424242] hover:bg-[#E5E7EB]"
                }`}
              >
                Attach Document
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocSection("REFERENCE");
                  setDocType("EXISTING_LEASE");
                }}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  docSection === "REFERENCE"
                    ? "bg-indigo-600 text-white"
                    : "bg-[#F4F5F7] text-[#424242] hover:bg-[#E5E7EB]"
                }`}
              >
                Reference Document
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocumentType)}
                className="px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              >
                {DOCUMENT_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label}
                  </option>
                ))}
              </select>
              <input
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Document title (e.g. Executed Renewal Deed)"
                className="px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
              <input
                value={docRemarks}
                onChange={(e) => setDocRemarks(e.target.value)}
                placeholder="Version remarks (optional)"
                className="px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
            </div>

            {!isClient && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#424242]">
                <input
                  type="checkbox"
                  checked={docClientVisible}
                  onChange={(e) => setDocClientVisible(e.target.checked)}
                  className="accent-[#FF5800]"
                />
                Visible to Client Organization in Document Center
              </label>
            )}
          </div>

          {/* Uploaded Binary Documents Table */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7]">
            <div className="px-5 py-3 bg-[#F8F9FA] flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-[#121214]">
              <span>Uploaded Documents ({c.documents?.length ?? 0})</span>
              <div className="flex items-center gap-1.5">
                {(["ALL", "ATTACH", "REFERENCE"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDocFilter(f)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      docFilter === f
                        ? "bg-[#121214] text-white"
                        : "bg-white border border-[#E5E7EB] text-[#52525B]"
                    }`}
                  >
                    {f === "ALL" ? "All" : f === "ATTACH" ? "Attached" : "Reference"}
                  </button>
                ))}
              </div>
            </div>
            {!c.documents || c.documents.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#52525B]">
                No files uploaded yet. Upload Existing Leases, Addendums, or Executed Agreements above.
              </div>
            ) : (
              c.documents
                .filter((d) => {
                  const isRef =
                    d.docType === "EXISTING_LEASE" ||
                    (d.remarks || "").trim().startsWith("[REF]");
                  if (docFilter === "REFERENCE") return isRef;
                  if (docFilter === "ATTACH") return !isRef;
                  return true;
                })
                .map((d) => {
                  const isRef =
                    d.docType === "EXISTING_LEASE" ||
                    (d.remarks || "").trim().startsWith("[REF]");
                  const cleanRemarks = (d.remarks || "").replace(/^\[REF\]\s*/i, "");
                  return (
                <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          isRef
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-[#FFF3ED] text-[#C2410C]"
                        }`}
                      >
                        {isRef ? "REFERENCE" : "ATTACHED"} • {d.docType.replace(/_/g, " ")} v{d.version}
                      </span>
                      <strong className="text-[#121214]">{d.title}</strong>
                      <span className="text-[10px] text-gray-500">
                        ({Math.max(1, Math.round(d.fileSize / 1024))} KB)
                      </span>
                    </div>
                    <div className="text-[11px] text-[#52525B] mt-0.5">
                      Uploaded by {d.uploadedBy} on {fmtDateTime(d.createdAt)}
                      {cleanRemarks ? ` • ${cleanRemarks}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPdfPreview({
                          url: `/api/cases/${c.id}/documents/${d.id}`,
                          title: `${d.title} (${d.fileName}) — v${d.version}`,
                        })
                      }
                      className="rounded-lg bg-[#121214] text-white px-3 py-1.5 font-bold inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <a
                      href={`/api/cases/${c.id}/documents/${d.id}?download=1`}
                      className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] text-[#121214] px-3 py-1.5 font-bold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 text-[#FF5800]" />
                      Download
                    </a>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(d.id)}
                        className="rounded-lg bg-red-50 text-red-700 p-1.5 hover:bg-red-600 hover:text-white transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                  );
                })
            )}
          </div>

          {/* Agreement Version History */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7]">
            <div className="px-5 py-3 bg-[#F8F9FA] text-xs font-extrabold text-[#121214] flex items-center justify-between">
              <span>Agreement &amp; Addendum Version History ({c.agreementVersions?.length ?? 0})</span>
              <button
                type="button"
                onClick={() => onOpenAgreementModal(c)}
                className="text-[#FF5800] hover:underline"
              >
                Open Legal Editor / Approval →
              </button>
            </div>
            {!c.agreementVersions || c.agreementVersions.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#52525B]">
                No drafted agreement versions yet. Use Agreement Center to create or approve a draft.
              </div>
            ) : (
              c.agreementVersions.map((v) => (
                <div key={v.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#FF5800]">v{v.versionNumber}</span>
                      <strong className="text-[#121214]">{v.title}</strong>
                      <span className="rounded-full bg-[#F4F5F7] px-2.5 py-0.5 text-[10px] font-bold text-[#121214]">
                        {DOCUMENT_STATUS_LABELS[v.docStatus] || v.docStatus}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#52525B] mt-0.5">
                      By {isClient ? "Negotiation Desk" : v.createdBy} on {fmtDateTime(v.createdAt)} •
                      Rent: ₹{v.currentRent.toLocaleString("en-IN")} → ₹
                      {v.revisedRent.toLocaleString("en-IN")}
                      {v.clientRemarks ? ` • Client Remarks: "${v.clientRemarks}"` : ""}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: VENDOR ASSIGNMENT & REASSIGNMENT HISTORY (Admin/Vendor) */}
      {subTab === "vendor" && !isClient && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7]">
          <div className="px-5 py-3.5 bg-[#F8F9FA] flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#121214] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#FF5800]" />
              Vendor Assignment &amp; Reassignment Audit History
            </span>
            <span className="text-[11px] font-mono text-[#52525B]">
              Original Assigned: {fmtDate(c.originalVendorAssignedAt)}
            </span>
          </div>
          {!c.vendorHistory || c.vendorHistory.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#52525B]">
              Current Vendor: {c.assignedNegotiator} • Assigned: {fmtDateTime(c.vendorAssignedAt)}
            </div>
          ) : (
            c.vendorHistory.map((vh) => (
              <div key={vh.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-[#121214]">{vh.vendorName}</strong>
                    {vh.isOriginal && (
                      <span className="rounded bg-[#121214] text-[#FFAC80] px-2 py-0.5 text-[10px] font-bold">
                        Original Assignment
                      </span>
                    )}
                    {!vh.unassignedAt && (
                      <span className="rounded bg-emerald-100 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                        Currently Active
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#52525B] mt-0.5">
                    Assigned by {vh.assignedBy} • Reason: {vh.reason || "Standard Assignment"}
                  </div>
                </div>
                <div className="text-right font-mono text-[11px] text-[#424242]">
                  <div>From: {fmtDateTime(vh.assignedAt)}</div>
                  {vh.unassignedAt && <div>To: {fmtDateTime(vh.unassignedAt)}</div>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 6: CHRONOLOGICAL ACTIVITY TIMELINE */}
      {subTab === "timeline" && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-[#121214] flex items-center gap-2">
            <History className="w-4 h-4 text-[#FF5800]" />
            Complete Chronological Activity Timeline
          </h2>
          <div className="space-y-3 border-l-2 border-[#FFAC80] ml-2 pl-4">
            {c.auditTrail.map((a) => (
              <div key={a.id} className="relative text-xs pb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5800] absolute -left-[22px] top-1 ring-4 ring-white" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#121214]">
                    {a.action.replace(/_/g, " ")}{" "}
                    <span className="font-normal text-[#52525B]">by {a.actor}</span>
                  </span>
                  <span className="font-mono text-[11px] text-gray-500">
                    {fmtDateTime(a.timestamp)}
                  </span>
                </div>
                <p className="text-[#424242] mt-0.5">{a.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* In-Browser PDF Preview Modal */}
      <PdfPreviewModal
        url={pdfPreview?.url ?? null}
        title={pdfPreview?.title}
        onClose={() => setPdfPreview(null)}
      />
    </div>
  );
}
