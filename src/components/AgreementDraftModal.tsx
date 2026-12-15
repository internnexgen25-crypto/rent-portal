"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  FileCheck2,
  FileText,
  RefreshCw,
  Scale,
  Send,
  X,
} from "lucide-react";
import {
  AgreementStatus,
  AgreementType,
  NegotiationCase,
  UserRole,
} from "@/types/portal";
import { DOCUMENT_STATUS_LABELS } from "@/lib/constants";
import { buildLegalAgreementDraft } from "@/lib/leaseClassifier";

interface AgreementDraftModalProps {
  siteCase: NegotiationCase;
  role: UserRole;
  onClose: () => void;
  onSaved: (updated: NegotiationCase) => Promise<void>;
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
  const [submitting, setSubmitting] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isReadOnlyClient = role === "CLIENT" || role === "ACCOUNTS";
  const clientCanDecide =
    role === "CLIENT" &&
    (siteCase.agreementStatus === "SENT_TO_CLIENT" ||
      siteCase.agreementStatus === "UNDER_CLIENT_REVIEW" ||
      siteCase.agreementStatus === "REVISION_REQUESTED");

  const handleRegenerate = (nextType: AgreementType = agreementType) => {
    const regenerated = buildLegalAgreementDraft(
      {
        ...siteCase,
        caseTrack:
          nextType === "LEASE_RENEWAL_AGREEMENT" ||
          nextType === "SUPPLEMENTAL_LEASE_AMENDMENT"
            ? "LEASE_RENEWAL"
            : siteCase.caseTrack,
      },
      {
        agreementType: nextType,
        effectiveDate,
        renewalMonths: Number(renewalMonths) || undefined,
        noticeDays: Number(noticeDays) || undefined,
        lockInMonths: Number(lockInMonths) || undefined,
        securityDepositNote,
        specialClauses,
        maskClientIdentity: maskClient,
      }
    );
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
      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementType,
          agreementTitle,
          agreementEffectiveDate: effectiveDate,
          agreementRenewalMonths: Number(renewalMonths) || 24,
          agreementNoticeDays: Number(noticeDays) || 30,
          agreementLockInMonths: Number(lockInMonths) || 0,
          agreementSecurityDepositNote: securityDepositNote,
          agreementSpecialClauses: specialClauses,
          escalationClause: escalationClause || undefined,
          agreementBody,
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

  const agreedRent = siteCase.agreedRent ?? siteCase.targetRent;
  const monthlySaving = Math.max(0, siteCase.currentRent - agreedRent);

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white text-[#18181B] max-w-3xl w-full max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl border border-[#D1D5DB]">
        {/* High Contrast Header */}
        <div className="bg-[#18181B] text-white p-5 flex items-start justify-between border-b-4 border-[#F15A24]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#F15A24] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                {siteCase.propertyCode}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#FFD8C7]">
                {siteCase.caseTrack === "LEASE_RENEWAL"
                  ? "Auto Track: Lease Renewal"
                  : "Auto Track: Rent Negotiation"}
              </span>
              <span className="rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold uppercase">
                Status: {DOCUMENT_STATUS_LABELS[siteCase.agreementStatus] || siteCase.agreementStatus.replace(/_/g, " ")}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold">
                v{siteCase.currentAgreementVersion || 1}
              </span>
            </div>
            <h3 className="text-lg font-extrabold mt-1.5">
              {agreementTitle}
            </h3>
            <p className="text-xs text-white/75 mt-0.5">
              Before: ₹{siteCase.currentRent.toLocaleString("en-IN")}/mo → Approved: ₹
              {agreedRent.toLocaleString("en-IN")}/mo (Saved ₹
              {monthlySaving.toLocaleString("en-IN")}/mo)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Indian Statutory Compliance Banner */}
          <div className="rounded-xl bg-[#FFF4EE] border border-[#FED7C3] p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 font-extrabold text-[#C2410C]">
              <Scale className="w-4 h-4 shrink-0" />
              <span>Indian Commercial Lease Law Checklist Applied</span>
            </div>
            <p className="text-[11px] text-[#52525B] leading-relaxed">
              Includes <strong>Registration Act, 1908 Sec. 17(1)(d)</strong> (compulsory registration if &gt;11 mos),{" "}
              <strong>Indian Stamp Act, 1899</strong> (state e-stamp),{" "}
              <strong>Transfer of Property Act Sec. 105/106/116</strong> (consideration, notice &amp; no holding over),{" "}
              <strong>Model Tenancy Act</strong> (written deed, max 6-mo deposit),{" "}
              <strong>TDS Sec. 194-I (10%)</strong> &amp;{" "}
              <strong>18% GST ({initialTemplate.agreementGstMode})</strong>.
            </p>
            {siteCase.trackReason && (
              <div className="text-[11px] font-semibold text-[#18181B]">
                Classification Reason: {siteCase.trackReason}
              </div>
            )}
          </div>

          {!isReadOnlyClient && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#52525B] mb-1">
                    Instrument Type
                  </label>
                  <select
                    value={agreementType}
                    onChange={(e) => {
                      const next = e.target.value as AgreementType;
                      setAgreementType(next);
                      handleRegenerate(next);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] font-semibold text-[#18181B]"
                  >
                    <option value="RENT_REDUCTION_ADDENDUM">
                      Rent Reduction Addendum Deed (TPA Sec. 105)
                    </option>
                    <option value="LEASE_RENEWAL_AGREEMENT">
                      Commercial Lease Renewal Agreement (TPA Sec. 116)
                    </option>
                    <option value="LEAVE_AND_LICENSE_AGREEMENT">
                      Leave &amp; License Agreement (Easements Act Sec. 52)
                    </option>
                    <option value="SUPPLEMENTAL_LEASE_AMENDMENT">
                      Supplemental Lease &amp; Rent Amendment Deed
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Effective Date
                  </label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] font-mono font-semibold text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={renewalMonths}
                    onChange={(e) => setRenewalMonths(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] font-bold text-[#18181B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Notice Period (Days)
                  </label>
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={noticeDays}
                    onChange={(e) => setNoticeDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] font-bold text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Lock-In (Months)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={lockInMonths}
                    onChange={(e) => setLockInMonths(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] font-bold text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Special Covenants (Optional)
                  </label>
                  <input
                    value={specialClauses}
                    onChange={(e) => setSpecialClauses(e.target.value)}
                    placeholder="e.g., 5% escalation after Yr 2"
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] text-[#18181B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Security Deposit Compliance Clause (Max 6 Months Commercial Cap)
                  </label>
                  <input
                    value={securityDepositNote}
                    onChange={(e) => setSecurityDepositNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Escalation Schedule Rule (Optional)
                  </label>
                  <input
                    value={escalationClause}
                    onChange={(e) => setEscalationClause(e.target.value)}
                    placeholder="e.g., 5% every 12 months / 0% flat"
                    className="w-full px-3 py-2 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] text-[#18181B]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="font-bold text-[#18181B] uppercase tracking-wider text-[11px]">
                  Full Legal Agreement &amp; Addendum Text
                </label>
                <button
                  type="button"
                  onClick={() => handleRegenerate()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] border border-[#D1D5DB] px-3 py-1.5 text-[11px] font-bold text-[#18181B]"
                >
                  <RefreshCw className="w-3 h-3 text-[#F15A24]" />
                  Regenerate Legal Clauses
                </button>
              </div>
            </>
          )}

          <textarea
            readOnly={isReadOnlyClient}
            rows={13}
            value={agreementBody}
            onChange={(e) => setAgreementBody(e.target.value)}
            className={`w-full rounded-xl border border-[#D1D5DB] p-3.5 font-mono text-[11px] leading-relaxed text-[#18181B] focus:outline-none ${
              isReadOnlyClient
                ? "bg-[#F9FAFB]"
                : "bg-white focus:border-[#F15A24]"
            }`}
          />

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

          {/* Action Footer */}
          <div className="pt-2 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(siteCase.agreementStatus !== "NONE" || role === "ADMIN") && (
                <a
                  href={`/api/cases/${siteCase.id}/agreement/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl bg-[#18181B] hover:bg-black text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[#FFAC80]" />
                  {role === "CLIENT"
                    ? "Download Official PDF (Blank Letterhead Top)"
                    : "Download Client PDF (Blank Letterhead Top)"}
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#18181B] px-4 py-2 text-xs font-bold"
              >
                Close
              </button>

              {clientCanDecide && (
                <div className="w-full rounded-xl bg-blue-50 border border-blue-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2 mb-1">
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
    </div>
  );
}
