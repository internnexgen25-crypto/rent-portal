"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  CheckCircle2,
  FileCheck2,
  FileText,
  IndianRupee,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import {
  AgreementStatus,
  AgreementStructuredData,
  AgreementType,
  NegotiationCase,
  UserRole,
} from "@/types/portal";
import { DOCUMENT_STATUS_LABELS } from "@/lib/constants";
import {
  buildLegalAgreementDraft,
  buildYearlyRentSchedule,
  computeAgreementExpiryDate,
  parseEscalationPercent,
} from "@/lib/leaseClassifier";

interface AgreementDraftModalProps {
  siteCase: NegotiationCase;
  role: UserRole;
  onClose: () => void;
  onSaved: (updated: NegotiationCase) => Promise<void>;
}

type ModalTab = "commercials" | "landlord" | "company" | "preview";

function readAndShrinkImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 220;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function getWorkflowStepIndex(status: AgreementStatus): number {
  switch (status) {
    case "NONE":
    case "DRAFT_PENDING":
      return 0;
    case "DRAFT_CREATED":
    case "PENDING_ADMIN":
      return 1;
    case "SENT_TO_CLIENT":
    case "UNDER_CLIENT_REVIEW":
    case "REVISION_REQUESTED":
      return 2;
    case "CLIENT_APPROVED":
    case "FINAL_DOCUMENT_CREATED":
    case "PENDING_EXECUTION":
      return 3;
    case "EXECUTED":
      return 4;
    default:
      return 0;
  }
}

export function AgreementDraftModal({
  siteCase,
  role,
  onClose,
  onSaved,
}: AgreementDraftModalProps) {
  const maskClient = role === "VENDOR";
  const initialTemplate = buildLegalAgreementDraft(siteCase, {
    maskClientIdentity: maskClient,
  });

  const [activeTab, setActiveTab] = useState<ModalTab>("commercials");
  const [agreementType, setAgreementType] = useState<AgreementType>(
    siteCase.agreementType || initialTemplate.agreementType
  );
  const [agreementTitle, setAgreementTitle] = useState(
    siteCase.agreementTitle || initialTemplate.agreementTitle
  );
  const [effectiveDate, setEffectiveDate] = useState(
    siteCase.agreementEffectiveDate || initialTemplate.agreementEffectiveDate
  );
  const [renewalMonths, setRenewalMonths] = useState(
    String(
      siteCase.agreementRenewalMonths ?? initialTemplate.agreementRenewalMonths
    )
  );
  const [noticeDays, setNoticeDays] = useState(
    String(siteCase.agreementNoticeDays ?? initialTemplate.agreementNoticeDays)
  );
  const [lockInMonths, setLockInMonths] = useState(
    String(
      siteCase.agreementLockInMonths ?? initialTemplate.agreementLockInMonths
    )
  );
  const [securityDepositNote, setSecurityDepositNote] = useState(
    siteCase.agreementSecurityDepositNote ||
      initialTemplate.agreementSecurityDepositNote
  );
  const [specialClauses, setSpecialClauses] = useState(
    siteCase.agreementSpecialClauses || ""
  );
  const [escalationClause, setEscalationClause] = useState(
    siteCase.escalationRule || ""
  );
  const [agreementBody, setAgreementBody] = useState(
    siteCase.agreementBody || initialTemplate.agreementBody
  );
  const [meta, setMeta] = useState<AgreementStructuredData>(() => ({
    ...initialTemplate.agreementMeta,
    ...(siteCase.agreementMeta || {}),
  }));

  const [submitting, setSubmitting] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isReadOnlyClient = role === "CLIENT" || role === "ACCOUNTS";
  const clientCanDecide =
    role === "CLIENT" &&
    (siteCase.agreementStatus === "SENT_TO_CLIENT" ||
      siteCase.agreementStatus === "UNDER_CLIENT_REVIEW" ||
      siteCase.agreementStatus === "REVISION_REQUESTED");

  const monthsCount = Math.max(1, Number(renewalMonths) || 60);
  const computedExpiryDate = useMemo(
    () =>
      meta.expiryDate ||
      computeAgreementExpiryDate(effectiveDate, monthsCount),
    [meta.expiryDate, effectiveDate, monthsCount]
  );

  const escalationPct =
    meta.escalationPercent ?? parseEscalationPercent(escalationClause || "5%");
  const negotiatedMonthlyRent =
    meta.negotiatedMonthlyRent ?? siteCase.agreedRent ?? siteCase.targetRent;

  const computedSchedule = useMemo(
    () =>
      buildYearlyRentSchedule({
        baseRent: negotiatedMonthlyRent,
        months: monthsCount,
        escalationPct,
        effectiveDate,
        maintenance: meta.maintenancePerMonth || "Zero",
      }),
    [
      negotiatedMonthlyRent,
      monthsCount,
      escalationPct,
      effectiveDate,
      meta.maintenancePerMonth,
    ]
  );

  const updateMeta = <K extends keyof AgreementStructuredData>(
    key: K,
    value: AgreementStructuredData[K]
  ) => {
    setMeta((prev) => ({ ...prev, [key]: value }));
  };

  const handlePhotoUpload = async (
    field: "landlordPhotoBase64" | "authorizedSignatoryPhotoBase64",
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const dataUrl = await readAndShrinkImageToDataUrl(file);
      updateMeta(field, dataUrl);
    } catch {
      setError("Could not process photo. Please choose a valid PNG or JPG.");
    }
  };

  const handleRegenerate = (nextType: AgreementType = agreementType) => {
    const nextMeta: AgreementStructuredData = {
      ...meta,
      effectiveDate,
      expiryDate: computeAgreementExpiryDate(effectiveDate, monthsCount),
      negotiatedMonthlyRent,
      escalationPercent: escalationPct,
      yearlyRents: computedSchedule,
      terminationNoticeMonths: Math.max(
        1,
        Math.round((Number(noticeDays) || 60) / 30)
      ),
    };
    const regenerated = buildLegalAgreementDraft(
      {
        ...siteCase,
        caseTrack:
          nextType === "LEASE_RENEWAL_AGREEMENT" ||
          nextType === "SUPPLEMENTAL_LEASE_AMENDMENT" ||
          nextType === "LEAVE_AND_LICENSE_AGREEMENT"
            ? "LEASE_RENEWAL"
            : siteCase.caseTrack,
        agreedRent: negotiatedMonthlyRent,
        escalationRule: escalationClause || `${escalationPct}% p.a.`,
        agreementMeta: nextMeta,
      },
      {
        agreementType: nextType,
        effectiveDate,
        renewalMonths: monthsCount,
        noticeDays: Number(noticeDays) || undefined,
        lockInMonths: Number(lockInMonths) || undefined,
        securityDepositNote,
        specialClauses,
        maskClientIdentity: maskClient,
        agreementMeta: nextMeta,
      }
    );
    setMeta(regenerated.agreementMeta);
    setAgreementTitle(regenerated.agreementTitle);
    setAgreementBody(regenerated.agreementBody);
  };

  const submitAgreement = async (
    mode:
      | "DRAFT"
      | "SEND_TO_CLIENT"
      | "FINAL_DOCUMENT_CREATED"
      | "PENDING_EXECUTION"
      | "EXECUTE"
  ) => {
    setError(null);
    setSubmitting(true);
    try {
      const nextStatus: AgreementStatus | undefined =
        mode === "FINAL_DOCUMENT_CREATED"
          ? "FINAL_DOCUMENT_CREATED"
          : mode === "PENDING_EXECUTION"
          ? "PENDING_EXECUTION"
          : mode === "EXECUTE"
          ? "EXECUTED"
          : undefined;

      const syncedMeta: AgreementStructuredData = {
        ...meta,
        effectiveDate,
        expiryDate: computeAgreementExpiryDate(effectiveDate, monthsCount),
        negotiatedMonthlyRent,
        escalationPercent: escalationPct,
        yearlyRents: computedSchedule,
        terminationNoticeMonths: Math.max(
          1,
          Math.round((Number(noticeDays) || 60) / 30)
        ),
      };

      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementType,
          agreementTitle,
          agreementEffectiveDate: effectiveDate,
          agreementRenewalMonths: monthsCount,
          agreementNoticeDays: Number(noticeDays) || 30,
          agreementLockInMonths: Number(lockInMonths) || 0,
          agreementSecurityDepositNote: securityDepositNote,
          agreementSpecialClauses: specialClauses,
          escalationClause: escalationClause || `${escalationPct}% p.a.`,
          agreementBody,
          agreementMeta: syncedMeta,
          nextStatus,
          sendToClient: mode === "SEND_TO_CLIENT",
          markExecuted: mode === "EXECUTE",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not process agreement.");
        return;
      }
      await onSaved(data.case);
      onClose();
    } catch {
      setError("Network error while saving agreement.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientDecision = async (approve: boolean) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientApprove: approve,
          clientRequestRevision: !approve,
          revisionNotes: revisionNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit decision.");
        return;
      }
      await onSaved(data.case);
      onClose();
    } catch {
      setError("Network error while submitting decision.");
    } finally {
      setSubmitting(false);
    }
  };

  const monthlySaving = Math.max(0, siteCase.currentRent - negotiatedMonthlyRent);
  const currentStepIdx = getWorkflowStepIndex(siteCase.agreementStatus);
  const workflowSteps = [
    "1. Draft Created",
    "2. Admin Review",
    "3. Sent to Client",
    "4. Client Approved",
    "5. Executed",
  ];

  const isExactLeaveAndLicenseFormat =
    agreementType === "LEAVE_AND_LICENSE_AGREEMENT" ||
    agreementType === "LEASE_RENEWAL_AGREEMENT";

  const tabs: { id: ModalTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "commercials",
      label: "1. Dates & Commercials",
      icon: <IndianRupee className="w-3.5 h-3.5" />,
    },
    {
      id: "landlord",
      label: "2. LL & Premises",
      icon: <Building2 className="w-3.5 h-3.5" />,
    },
    ...(!maskClient
      ? [
          {
            id: "company" as ModalTab,
            label: "3. Company GST & Signatory",
            icon: <UserCheck className="w-3.5 h-3.5" />,
          },
        ]
      : []),
    {
      id: "preview",
      label: maskClient ? "3. Legal Preview & Submit" : "4. Legal Preview & Release",
      icon: <FileCheck2 className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white text-[#18181B] max-w-4xl w-full max-h-[94vh] flex flex-col rounded-2xl shadow-2xl border border-[#D1D5DB] overflow-hidden">
        {/* High Contrast Header */}
        <div className="bg-[#18181B] text-white px-5 py-4 flex items-start justify-between border-b-4 border-[#F15A24] shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#F15A24] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                {siteCase.propertyCode}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#FFD8C7]">
                {siteCase.caseTrack === "LEASE_RENEWAL"
                  ? "Track: Lease Renewal"
                  : "Track: Rent Negotiation"}
              </span>
              <span className="rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold uppercase">
                Status:{" "}
                {DOCUMENT_STATUS_LABELS[siteCase.agreementStatus] ||
                  siteCase.agreementStatus.replace(/_/g, " ")}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold">
                v{siteCase.currentAgreementVersion || 1}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold mt-1.5">
              {agreementTitle}
            </h3>
            <p className="text-xs text-white/75 mt-0.5">
              Before: ₹{siteCase.currentRent.toLocaleString("en-IN")}/mo →
              Negotiated Year-1: ₹{negotiatedMonthlyRent.toLocaleString("en-IN")}/mo (Saved ₹
              {monthlySaving.toLocaleString("en-IN")}/mo)
            </p>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg hover:bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5-Stage Agreement Release Workflow Bar */}
        <div className="bg-[#F9FAFB] border-b border-[#E5E7EB] px-5 py-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {workflowSteps.map((stepLabel, idx) => {
              const done = idx < currentStepIdx || siteCase.agreementStatus === "EXECUTED";
              const active = idx === currentStepIdx && siteCase.agreementStatus !== "EXECUTED";
              return (
                <div key={stepLabel} className="flex items-center gap-1.5">
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center ${
                      done
                        ? "bg-emerald-600 text-white"
                        : active
                        ? "bg-[#F15A24] text-white"
                        : "bg-[#E5E7EB] text-[#6B7280]"
                    }`}
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      done
                        ? "text-emerald-700"
                        : active
                        ? "text-[#18181B]"
                        : "text-[#6B7280]"
                    }`}
                  >
                    {stepLabel.replace(/^\d+\.\s*/, "")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Guided 4-Step Tabs */}
        <div className="bg-white border-b border-[#E5E7EB] px-5 pt-2 flex flex-wrap gap-1.5 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 text-xs font-bold rounded-t-lg border-b-2 inline-flex items-center gap-1.5 transition-colors ${
                activeTab === t.id
                  ? "border-[#F15A24] text-[#F15A24] bg-[#FFF8F5]"
                  : "border-transparent text-[#52525B] hover:text-[#18181B] hover:bg-[#F9FAFB]"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {/* Indian Statutory Compliance Banner */}
          <div className="rounded-xl bg-[#FFF4EE] border border-[#FED7C3] p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-[#C2410C]">
                <Scale className="w-4 h-4 shrink-0" />
                <span>
                  {isExactLeaveAndLicenseFormat
                    ? "Exact 16-Page Leave & License Renewal Legal Deed Template Active"
                    : "Indian Commercial Lease Law Checklist Applied"}
                </span>
              </div>
              {isExactLeaveAndLicenseFormat && (
                <span className="rounded-full bg-[#C2410C] text-white px-2 py-0.5 text-[10px] font-bold">
                  Times Roman • 22 Clauses + Schedule I
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#52525B] leading-relaxed">
              Includes <strong>Registration Act, 1908 Sec. 17(1)(d)</strong>,{" "}
              <strong>Indian Stamp Act, 1899</strong>,{" "}
              <strong>Transfer of Property Act Sec. 105/106/116</strong>,{" "}
              <strong>TDS Sec. 194-I</strong> &amp; <strong>GST Clause</strong>.
              Only the dynamic site, LL, signatory &amp; commercial variables change per site.
            </p>
          </div>

          {/* TAB 1: DATES & COMMERCIALS */}
          {activeTab === "commercials" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#52525B] mb-1">
                    Legal Instrument Type
                  </label>
                  <select
                    disabled={isReadOnlyClient}
                    value={agreementType}
                    onChange={(e) => {
                      const next = e.target.value as AgreementType;
                      setAgreementType(next);
                      handleRegenerate(next);
                    }}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  >
                    <option value="LEAVE_AND_LICENSE_AGREEMENT">
                      Leave &amp; License Renewal Agreement (16-Page Exact Format)
                    </option>
                    <option value="LEASE_RENEWAL_AGREEMENT">
                      Complete Lease Renewal Agreement (16-Page Format)
                    </option>
                    <option value="RENT_REDUCTION_ADDENDUM">
                      Rent Reduction Addendum Draft
                    </option>
                    <option value="SUPPLEMENTAL_LEASE_AMENDMENT">
                      Supplemental Lease Amendment
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Agreement Execution Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={meta.executionDate || ""}
                    onChange={(e) => updateMeta("executionDate", e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Execution Place / City
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    value={meta.executionPlace || ""}
                    onChange={(e) => updateMeta("executionPlace", e.target.value)}
                    placeholder="e.g. Faridabad"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    <Calendar className="w-3 h-3 inline mr-1 text-[#F15A24]" />
                    Revised Start / Effective Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEffectiveDate(val);
                      updateMeta(
                        "expiryDate",
                        computeAgreementExpiryDate(val, monthsCount)
                      );
                    }}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="number"
                    min={1}
                    value={renewalMonths}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRenewalMonths(val);
                      updateMeta(
                        "expiryDate",
                        computeAgreementExpiryDate(
                          effectiveDate,
                          Math.max(1, Number(val) || 60)
                        )
                      );
                    }}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Auto-Calculated Expiry Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={computedExpiryDate}
                    onChange={(e) => updateMeta("expiryDate", e.target.value)}
                    className="w-full rounded-xl bg-[#F9FAFB] border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Prior Agreement Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={meta.previousAgreementDate || ""}
                    onChange={(e) =>
                      updateMeta("previousAgreementDate", e.target.value)
                    }
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Prior Term Start Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={meta.previousTermStart || ""}
                    onChange={(e) =>
                      updateMeta("previousTermStart", e.target.value)
                    }
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Prior Term End Date
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="date"
                    value={meta.previousTermEnd || ""}
                    onChange={(e) =>
                      updateMeta("previousTermEnd", e.target.value)
                    }
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Notice Period (Days)
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="number"
                    min={15}
                    value={noticeDays}
                    onChange={(e) => setNoticeDays(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Lock-In (Months)
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    type="number"
                    min={0}
                    value={lockInMonths}
                    onChange={(e) => setLockInMonths(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F9FAFB]"
                  />
                </div>
              </div>

              {/* Negotiated Commercials Row */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
                <div className="font-extrabold text-[#18181B] flex items-center justify-between">
                  <span>New Negotiated Commercials &amp; Escalation Schedule</span>
                  <span className="text-[11px] font-semibold text-[#059669]">
                    Monthly Saving: ₹{monthlySaving.toLocaleString("en-IN")}/mo
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Year-1 Monthly Rent (₹)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={1}
                      value={negotiatedMonthlyRent}
                      onChange={(e) =>
                        updateMeta(
                          "negotiatedMonthlyRent",
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-bold text-[#18181B] disabled:bg-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      GST Treatment
                    </label>
                    <select
                      disabled={isReadOnlyClient}
                      value={meta.rentIncludesGst === false ? "extra" : "including"}
                      onChange={(e) =>
                        updateMeta("rentIncludesGst", e.target.value === "including")
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F3F4F6]"
                    >
                      <option value="including">Including GST</option>
                      <option value="extra">+ Applicable GST (18%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Annual Escalation (%)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      step="0.5"
                      min={0}
                      max={30}
                      value={escalationPct}
                      onChange={(e) => {
                        const pct = Number(e.target.value) || 0;
                        updateMeta("escalationPercent", pct);
                        setEscalationClause(`${pct}% p.a.`);
                      }}
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Security Deposit (₹)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={0}
                      value={meta.securityDeposit ?? siteCase.securityDeposit ?? 0}
                      onChange={(e) =>
                        updateMeta("securityDeposit", Number(e.target.value) || 0)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Maintenance / Month
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.maintenancePerMonth || "Zero"}
                      onChange={(e) =>
                        updateMeta("maintenancePerMonth", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B] disabled:bg-[#F3F4F6]"
                    />
                  </div>
                </div>

                {/* Live Bordered Multi-Year Escalation Schedule Table */}
                <div className="overflow-x-auto rounded-xl border border-[#D1D5DB] bg-white">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-[#18181B] text-white text-left">
                        <th className="px-3 py-2 font-bold border-r border-white/15">
                          Period
                        </th>
                        <th className="px-3 py-2 font-bold border-r border-white/15">
                          Dates
                        </th>
                        <th className="px-3 py-2 font-bold border-r border-white/15">
                          License Fee ({meta.rentIncludesGst === false ? "+ GST" : "Incl. GST"})
                        </th>
                        <th className="px-3 py-2 font-bold border-r border-white/15">
                          Maintenance
                        </th>
                        <th className="px-3 py-2 font-bold">Escalation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {computedSchedule.map((row) => (
                        <tr key={row.yearIndex} className="border-t border-[#E5E7EB]">
                          <td className="px-3 py-1.5 font-bold border-r border-[#E5E7EB]">
                            {row.yearLabel}
                          </td>
                          <td className="px-3 py-1.5 border-r border-[#E5E7EB]">
                            {row.period}
                          </td>
                          <td className="px-3 py-1.5 font-extrabold text-[#18181B] border-r border-[#E5E7EB]">
                            Rs. {row.monthlyRent.toLocaleString("en-IN")}/-
                          </td>
                          <td className="px-3 py-1.5 border-r border-[#E5E7EB]">
                            {row.maintenance}
                          </td>
                          <td className="px-3 py-1.5 text-[#52525B]">
                            {row.yearIndex === 1
                              ? "Base Year"
                              : `${row.escalationPct}% increase`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Page 1 Stamp Duty Summary Values */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Stamp Duty %
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.stampDutyPercent || ""}
                      onChange={(e) => updateMeta("stampDutyPercent", e.target.value)}
                      placeholder="e.g. 2.00"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      SD on Security Deposit
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.stampDutyOnDeposit || ""}
                      onChange={(e) => updateMeta("stampDutyOnDeposit", e.target.value)}
                      placeholder="e.g. 2.00"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      SD in Agreement
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.stampDutyPaidInAgreement || ""}
                      onChange={(e) =>
                        updateMeta("stampDutyPaidInAgreement", e.target.value)
                      }
                      placeholder="e.g. 100"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Actual SD Paid (Rs.)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.actualStampDutyPaid || ""}
                      onChange={(e) =>
                        updateMeta("actualStampDutyPaid", e.target.value)
                      }
                      placeholder="e.g. Rs. 100/-"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Security Deposit Note
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    value={securityDepositNote}
                    onChange={(e) => setSecurityDepositNote(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Special Covenants / Commercial Overrides
                  </label>
                  <input
                    disabled={isReadOnlyClient}
                    value={specialClauses}
                    onChange={(e) => setSpecialClauses(e.target.value)}
                    placeholder="e.g. GST included, DG backup, signage rights..."
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold text-[#18181B]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LANDLORD (LL) & PREMISES */}
          {activeTab === "landlord" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#18181B]">
                    Licensor / Landlord (LL) Actual KYC Details (Page 1 &amp; Execution)
                  </span>
                  {!isReadOnlyClient && (
                    <label className="cursor-pointer rounded-lg bg-white border border-[#D1D5DB] hover:border-[#F15A24] px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                      {meta.landlordPhotoBase64 ? "Change LL Photo" : "Upload LL Photo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) =>
                          handlePhotoUpload("landlordPhotoBase64", e.target.files?.[0])
                        }
                      />
                    </label>
                  )}
                </div>

                {meta.landlordPhotoBase64 && (
                  <div className="flex items-center gap-3">
                    <img
                      src={meta.landlordPhotoBase64}
                      alt="Landlord Photograph"
                      className="w-14 h-16 object-cover rounded border border-[#D1D5DB]"
                    />
                    {!isReadOnlyClient && (
                      <button
                        type="button"
                        onClick={() => updateMeta("landlordPhotoBase64", undefined)}
                        className="text-[11px] font-bold text-red-600 hover:underline"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL Full Legal Name *
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordName || ""}
                      onChange={(e) => updateMeta("landlordName", e.target.value)}
                      placeholder="e.g. Mrs. Parveen Miglani"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL Aadhaar / UID No.
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordAadhaar || ""}
                      onChange={(e) => updateMeta("landlordAadhaar", e.target.value)}
                      placeholder="e.g. 5859 3853 6968"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL PAN Number
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordPan || ""}
                      onChange={(e) =>
                        updateMeta("landlordPan", e.target.value.toUpperCase())
                      }
                      placeholder="e.g. BJGPM3009F"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL Relation (W/o, S/o, D/o)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordRelation || ""}
                      onChange={(e) => updateMeta("landlordRelation", e.target.value)}
                      placeholder="e.g. W/o Late Sh. Kishan Lal"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL Age (Years)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordAge || ""}
                      onChange={(e) => updateMeta("landlordAge", e.target.value)}
                      placeholder="e.g. 59"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      LL GSTIN (if registered)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.landlordGstin || ""}
                      onChange={(e) =>
                        updateMeta("landlordGstin", e.target.value.toUpperCase())
                      }
                      placeholder="Optional"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    LL Complete Residential Address *
                  </label>
                  <textarea
                    disabled={isReadOnlyClient}
                    rows={2}
                    value={meta.landlordAddress || ""}
                    onChange={(e) => updateMeta("landlordAddress", e.target.value)}
                    placeholder="Full residential address as on Aadhaar / Property title"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    LL Ownership Title Recital (Recital A)
                  </label>
                  <textarea
                    disabled={isReadOnlyClient}
                    rows={2}
                    value={meta.titleRecital || ""}
                    onChange={(e) => updateMeta("titleRecital", e.target.value)}
                    placeholder="e.g. absolute owner and in exclusive possession by virtue of Sale Deed..."
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
                <div className="font-extrabold text-[#18181B]">
                  Licensed Premises &amp; Schedule I Description
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Premises Address (Shop / Building / Street / City / Pincode) *
                  </label>
                  <textarea
                    disabled={isReadOnlyClient}
                    rows={2}
                    value={meta.premisesAddress || ""}
                    onChange={(e) => updateMeta("premisesAddress", e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Floor
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.premisesFloor || ""}
                      onChange={(e) => updateMeta("premisesFloor", e.target.value)}
                      placeholder="e.g. Ground Floor"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Carpet Area (Sq. Ft.)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      value={meta.carpetAreaSqFt || ""}
                      onChange={(e) =>
                        updateMeta("carpetAreaSqFt", Number(e.target.value) || undefined)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Area Text (e.g. 166.66 sq yds)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.premisesAreaSqYards || ""}
                      onChange={(e) =>
                        updateMeta("premisesAreaSqYards", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Court Jurisdiction City
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.jurisdictionCity || ""}
                      onChange={(e) => updateMeta("jurisdictionCity", e.target.value)}
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Schedule I Boundaries (East / West / North / South)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.propertyBoundaries || ""}
                      onChange={(e) =>
                        updateMeta("propertyBoundaries", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Permitted Business Purpose
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.businessPurpose || ""}
                      onChange={(e) => updateMeta("businessPurpose", e.target.value)}
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: COMPANY GST & AUTHORIZED SIGNATORY (Hidden from VENDOR) */}
          {activeTab === "company" && !maskClient && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
                <div className="font-extrabold text-[#18181B] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#059669]" />
                  <span>
                    Licensee Company Registered Office &amp; GST Details
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-[#52525B] mb-1">
                      Company Legal Name *
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.companyName || ""}
                      onChange={(e) => updateMeta("companyName", e.target.value)}
                      placeholder="e.g. DAVAINDIA HEALTH MART LIMITED"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Company GSTIN *
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.companyGstin || ""}
                      onChange={(e) =>
                        updateMeta("companyGstin", e.target.value.toUpperCase())
                      }
                      placeholder="e.g. 24AABCD1234E1Z5"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Company PAN
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.companyPan || ""}
                      onChange={(e) =>
                        updateMeta("companyPan", e.target.value.toUpperCase())
                      }
                      placeholder="e.g. AABCD1234E"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold uppercase"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block font-bold text-[#52525B] mb-1">
                      Registered Office Address (GST Registered Address) *
                    </label>
                    <textarea
                      disabled={isReadOnlyClient}
                      rows={2}
                      value={meta.companyRegisteredAddress || ""}
                      onChange={(e) =>
                        updateMeta("companyRegisteredAddress", e.target.value)
                      }
                      placeholder="Registered address of the company as per GST certificate"
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Companies Act Year
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.companyActYear || "2013"}
                      onChange={(e) => updateMeta("companyActYear", e.target.value)}
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#18181B]">
                    Authorized Signatory Details (Board Resolution &amp; KYC)
                  </span>
                  {!isReadOnlyClient && (
                    <label className="cursor-pointer rounded-lg bg-white border border-[#D1D5DB] hover:border-[#F15A24] px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                      {meta.authorizedSignatoryPhotoBase64
                        ? "Change Signatory Photo"
                        : "Upload Signatory Photo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) =>
                          handlePhotoUpload(
                            "authorizedSignatoryPhotoBase64",
                            e.target.files?.[0]
                          )
                        }
                      />
                    </label>
                  )}
                </div>

                {meta.authorizedSignatoryPhotoBase64 && (
                  <div className="flex items-center gap-3">
                    <img
                      src={meta.authorizedSignatoryPhotoBase64}
                      alt="Authorized Signatory"
                      className="w-14 h-16 object-cover rounded border border-[#D1D5DB]"
                    />
                    {!isReadOnlyClient && (
                      <button
                        type="button"
                        onClick={() =>
                          updateMeta("authorizedSignatoryPhotoBase64", undefined)
                        }
                        className="text-[11px] font-bold text-red-600 hover:underline"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Authorized Signatory Name *
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.authorizedSignatoryName || ""}
                      onChange={(e) =>
                        updateMeta("authorizedSignatoryName", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Signatory Aadhaar / UID
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.authorizedSignatoryAadhaar || ""}
                      onChange={(e) =>
                        updateMeta("authorizedSignatoryAadhaar", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Signatory PAN
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.authorizedSignatoryPan || ""}
                      onChange={(e) =>
                        updateMeta(
                          "authorizedSignatoryPan",
                          e.target.value.toUpperCase()
                        )
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-mono font-semibold uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Board Resolution Date
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={meta.boardResolutionDate || ""}
                      onChange={(e) =>
                        updateMeta("boardResolutionDate", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-[#52525B] mb-1">
                      Signatory Parentage / Relation
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.authorizedSignatoryRelation || ""}
                      onChange={(e) =>
                        updateMeta("authorizedSignatoryRelation", e.target.value)
                      }
                      placeholder="e.g. S/o Sh. ..."
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-[#52525B] mb-1">
                      Signatory Residential Address
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.authorizedSignatoryAddress || ""}
                      onChange={(e) =>
                        updateMeta("authorizedSignatoryAddress", e.target.value)
                      }
                      className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-2 font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Witnesses */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
                <div className="space-y-2">
                  <div className="font-bold text-[#18181B]">Witness 1</div>
                  <input
                    disabled={isReadOnlyClient}
                    value={meta.witness1Name || ""}
                    onChange={(e) => updateMeta("witness1Name", e.target.value)}
                    placeholder="Witness 1 Full Name"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                  />
                  <input
                    disabled={isReadOnlyClient}
                    value={meta.witness1Address || ""}
                    onChange={(e) => updateMeta("witness1Address", e.target.value)}
                    placeholder="Witness 1 Parentage / Address"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                  />
                </div>
                <div className="space-y-2">
                  <div className="font-bold text-[#18181B]">Witness 2</div>
                  <input
                    disabled={isReadOnlyClient}
                    value={meta.witness2Name || ""}
                    onChange={(e) => updateMeta("witness2Name", e.target.value)}
                    placeholder="Witness 2 Full Name"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                  />
                  <input
                    disabled={isReadOnlyClient}
                    value={meta.witness2Address || ""}
                    onChange={(e) => updateMeta("witness2Address", e.target.value)}
                    placeholder="Witness 2 Parentage / Address"
                    className="w-full rounded-xl bg-white border border-[#D1D5DB] px-3 py-1.5 font-semibold"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: LEGAL PREVIEW & RELEASE */}
          {activeTab === "preview" && (
            <div className="space-y-3">
              {!isReadOnlyClient && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold text-[#52525B]">
                    Syncs your entered Dates, Multi-Year Commercials, LL KYC &amp; Company GST into the legal text before saving.
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRegenerate()}
                    className="rounded-xl bg-[#18181B] hover:bg-black text-white px-3 py-1.5 font-bold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#FFAC80]" />
                    Sync &amp; Regenerate Clauses
                  </button>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-[#52525B] flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#F15A24]" />
                    Legal Clauses Preview ({agreementType.replace(/_/g, " ")})
                  </label>
                  <span className="text-[10px] font-semibold text-[#6B7280]">
                    PDF generator renders exact 16-page Times Roman layout from saved inputs
                  </span>
                </div>
                <textarea
                  readOnly={isReadOnlyClient}
                  rows={12}
                  value={agreementBody}
                  onChange={(e) => setAgreementBody(e.target.value)}
                  className={`w-full rounded-xl border border-[#D1D5DB] p-3.5 font-mono text-[11px] leading-relaxed text-[#18181B] focus:outline-none ${
                    isReadOnlyClient
                      ? "bg-[#F9FAFB]"
                      : "bg-white focus:border-[#F15A24]"
                  }`}
                />
              </div>
            </div>
          )}

          {siteCase.agreementVersions?.[0]?.clientRemarks && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-900">
              Client Revision Note: {siteCase.agreementVersions[0].clientRemarks}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 font-semibold text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F9FAFB] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {(siteCase.agreementStatus !== "NONE" || role === "ADMIN") && (
              <a
                href={`/api/cases/${siteCase.id}/agreement/pdf`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-[#18181B] hover:bg-black text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#FFAC80]" />
                {isExactLeaveAndLicenseFormat
                  ? "Download Legal Agreement PDF (16-Page Format)"
                  : role === "CLIENT"
                  ? "Download Official PDF (Blank Letterhead Top)"
                  : "Download Client PDF (Blank Letterhead Top)"}
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== "preview" && (
              <button
                type="button"
                onClick={() => {
                  const order: ModalTab[] = maskClient
                    ? ["commercials", "landlord", "preview"]
                    : ["commercials", "landlord", "company", "preview"];
                  const idx = order.indexOf(activeTab);
                  if (idx >= 0 && idx < order.length - 1) {
                    setActiveTab(order[idx + 1]);
                  }
                }}
                className="rounded-xl bg-white border border-[#D1D5DB] hover:border-[#F15A24] text-[#18181B] px-3 py-2 text-xs font-bold"
              >
                Next Step →
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#E5E7EB] hover:bg-[#D1D5DB] text-[#18181B] px-4 py-2 text-xs font-bold"
            >
              Close
            </button>

            {clientCanDecide && (
              <div className="w-full rounded-xl bg-blue-50 border border-blue-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2 mt-1">
                <input
                  value={revisionNote}
                  onChange={(e) => setRevisionNote(e.target.value)}
                  placeholder="Mandatory remark if requesting edits / optional on approval..."
                  className="flex-1 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs text-[#18181B]"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={submitting}
                    type="button"
                    onClick={() => handleClientDecision(false)}
                    className="rounded-lg bg-white border border-blue-300 hover:bg-blue-100 text-blue-800 px-3 py-1.5 text-xs font-bold"
                  >
                    Request Revision
                  </button>
                  <button
                    disabled={submitting}
                    type="button"
                    onClick={() => handleClientDecision(true)}
                    className="rounded-lg bg-[#059669] hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {submitting ? "Approving..." : "Approve Draft (Client Approval)"}
                  </button>
                </div>
              </div>
            )}

            {role === "VENDOR" && (
              <button
                disabled={submitting}
                type="button"
                onClick={() => submitAgreement("DRAFT")}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? "Submitting..."
                  : siteCase.agreementStatus === "PENDING_ADMIN" ||
                    siteCase.agreementStatus === "DRAFT_CREATED"
                  ? "Update Draft for Admin"
                  : "Submit Draft for Admin Review"}
              </button>
            )}

            {role === "ADMIN" && (
              <>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("DRAFT")}
                  className="rounded-xl bg-white border border-[#D1D5DB] hover:border-[#18181B] text-[#18181B] px-3 py-2 text-xs font-bold"
                >
                  Save Draft
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("SEND_TO_CLIENT")}
                  className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send to Client
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("FINAL_DOCUMENT_CREATED")}
                  className="rounded-xl bg-[#F5F6F8] border border-[#D1D5DB] hover:border-[#18181B] text-[#18181B] px-3 py-2 text-xs font-bold"
                >
                  Final Doc Ready
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("PENDING_EXECUTION")}
                  className="rounded-xl bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 px-3 py-2 text-xs font-bold"
                >
                  Pending Execution
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("EXECUTE")}
                  className="rounded-xl bg-[#059669] hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {submitting ? "Executing..." : "Mark Executed"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
