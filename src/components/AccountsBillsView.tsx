"use client";

import React, { useMemo, useState } from "react";
import {
  IndianRupee,
  FileText,
  CheckCircle2,
  Clock,
  Calculator,
  X,
  Plus,
  TrendingUp,
} from "lucide-react";
import {
  AutoBill,
  InvoiceRateType,
  NegotiationCase,
} from "@/types/portal";
import {
  MiniRingKpiCard,
  SignalActionKpiCard,
  StageDonutChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import { CaseTrackBadge, getCaseTrackTheme } from "./StatusBadge";

interface AccountsBillsViewProps {
  bills: AutoBill[];
  cases: NegotiationCase[];
  onRefresh: () => Promise<void>;
  readOnly?: boolean;
}

export function AccountsBillsView({
  bills,
  cases,
  onRefresh,
  readOnly = false,
}: AccountsBillsViewProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingBill, setEditingBill] = useState<AutoBill | null>(null);
  const [creatingForCase, setCreatingForCase] =
    useState<NegotiationCase | null>(null);

  // Rate-based Invoice builder state (Default: Total Saving x 6 Months + Legal Charges 1800)
  const [rateType, setRateType] =
    useState<InvoiceRateType>("SIX_MONTH_SAVINGS_FEE");
  const [rateValue, setRateValue] = useState<string>("100");
  const [legalCharges, setLegalCharges] = useState<string>("1800");
  const [revisedRentFrom, setRevisedRentFrom] = useState<string>("");
  const [gstPercent, setGstPercent] = useState<string>("18");
  const [invoiceNotes, setInvoiceNotes] = useState<string>("");
  const [savingRate, setSavingRate] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);

  const approvedStoresWithoutInvoice = useMemo(() => {
    const invoicedCaseIds = new Set(bills.map((b) => b.caseId));
    return cases.filter(
      (c) => c.stage === "APPROVED" && !invoicedCaseIds.has(c.id)
    );
  }, [cases, bills]);

  const openCreateModal = (c: NegotiationCase) => {
    setCreatingForCase(c);
    setEditingBill(null);
    setRateType("SIX_MONTH_SAVINGS_FEE");
    setRateValue("100");
    setLegalCharges("1800");
    setRevisedRentFrom(
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Immediate"
    );
    setGstPercent("18");
    setInvoiceNotes(
      `6-Mo Rent Saving Settlement for ${c.propertyCode} (${c.approvedPercent ?? 0}% negotiated)`
    );
  };

  const openEditRateModal = (b: AutoBill) => {
    setEditingBill(b);
    setCreatingForCase(null);
    setRateType(b.rateType || "SIX_MONTH_SAVINGS_FEE");
    setRateValue(String(b.rateValue ?? 100));
    setLegalCharges(String(b.legalCharges ?? b.conveyanceFee ?? 1800));
    setRevisedRentFrom(b.revisedRentFrom || "");
    setGstPercent(String(b.gstPercent ?? 18));
    setInvoiceNotes(b.invoiceNotes || "");
  };

  const activeSavings = useMemo(() => {
    if (editingBill) {
      return {
        monthly: editingBill.monthlySavings,
        sixMonth: editingBill.sixMonthSavings || editingBill.monthlySavings * 6,
        annual: editingBill.annualSavings,
      };
    }
    if (creatingForCase) {
      const agreed =
        creatingForCase.agreedRent ?? creatingForCase.targetRent;
      const monthly = Math.max(0, creatingForCase.currentRent - agreed);
      return { monthly, sixMonth: monthly * 6, annual: monthly * 12 };
    }
    return { monthly: 0, sixMonth: 0, annual: 0 };
  }, [editingBill, creatingForCase]);

  const liveCalc = useMemo(() => {
    const rv = Number(rateValue) || 0;
    const leg = Number(legalCharges) || 0;
    const gstPct = Number(gstPercent) || 0;
    let base = 0;
    if (rateType === "SIX_MONTH_SAVINGS_FEE") {
      base = Math.round((activeSavings.sixMonth * rv) / 100);
    } else if (rateType === "ANNUAL_SAVINGS_PCT") {
      base = Math.round((activeSavings.annual * rv) / 100);
    } else if (rateType === "MONTHLY_SAVINGS_PCT") {
      base = Math.round((activeSavings.monthly * rv) / 100);
    } else {
      base = Math.round(rv);
    }
    const subtotal = base + Math.round(leg);
    const gstAmount = Math.round((subtotal * gstPct) / 100);
    const total = subtotal + gstAmount;
    return { base, legal: Math.round(leg), gstAmount, total };
  }, [activeSavings, rateType, rateValue, legalCharges, gstPercent]);

  const handleSaveInvoiceRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBillError(null);
    setSavingRate(true);
    try {
      if (creatingForCase) {
        const res = await fetch("/api/bills", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseId: creatingForCase.id,
            rateType,
            rateValue: Number(rateValue) || 0,
            legalCharges: Number(legalCharges) || 0,
            revisedRentFrom: revisedRentFrom.trim(),
            gstPercent: Number(gstPercent) || 0,
            invoiceNotes,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setBillError(data?.error || "Could not create invoice.");
          return;
        }
        setCreatingForCase(null);
        await onRefresh();
      } else if (editingBill) {
        const res = await fetch(`/api/bills/${editingBill.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rateType,
            rateValue: Number(rateValue) || 0,
            legalCharges: Number(legalCharges) || 0,
            revisedRentFrom: revisedRentFrom.trim(),
            gstPercent: Number(gstPercent) || 0,
            invoiceNotes,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setBillError(data?.error || "Could not update invoice.");
          return;
        }
        setEditingBill(null);
        await onRefresh();
      }
    } finally {
      setSavingRate(false);
    }
  };

  const handleStatusChange = async (
    billId: string,
    status: "APPROVED" | "PAID"
  ) => {
    setBillError(null);
    setUpdatingId(billId);
    try {
      const res = await fetch(`/api/bills/${billId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBillError(data?.error || "Could not update invoice status.");
        return;
      }
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  };

  const autoSubmittedBills = bills.filter((b) => b.status === "AUTO_SUBMITTED");
  const approvedBillsOnly = bills.filter((b) => b.status === "APPROVED");
  const pendingBills = bills.filter((b) => b.status !== "PAID");
  const paidBills = bills.filter((b) => b.status === "PAID");
  const totalPending = pendingBills.reduce(
    (acc, b) => acc + b.totalBillAmount,
    0
  );
  const totalPaid = paidBills.reduce((acc, b) => acc + b.totalBillAmount, 0);
  const totalAllBilled = totalPending + totalPaid;
  const totalGst = bills.reduce((acc, b) => acc + b.gstAmount, 0);
  const potentialMonthlySavings = approvedStoresWithoutInvoice.reduce(
    (acc, c) =>
      acc + Math.max(0, c.currentRent - (c.agreedRent ?? c.targetRent)),
    0
  );
  const approvedPortfolioCases = cases.filter((c) => c.stage === "APPROVED");
  const totalMonthlySavingsSecured = approvedPortfolioCases.reduce(
    (acc, c) =>
      acc + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
    0
  );
  const totalBeforeRentApproved = approvedPortfolioCases.reduce(
    (acc, c) => acc + c.currentRent,
    0
  );
  const totalAfterRentApproved = approvedPortfolioCases.reduce(
    (acc, c) => acc + (c.agreedRent ?? c.currentRent),
    0
  );

  return (
    <div className="space-y-4 animate-fade-up">
      {/* ONE-SIGHT ACCOUNTS SUMMARY STRIP */}
      <div className="rounded-2xl bg-gradient-to-r from-[#121214] via-[#1B1319] to-[#121214] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="space-y-0.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#FFAC80]">
            One-Sight Settlement &amp; GST Billing Command
          </div>
          <div className="text-xs sm:text-sm font-bold text-white">
            {approvedPortfolioCases.length} Approved Stores (₹
            {totalMonthlySavingsSecured.toLocaleString("en-IN")}/mo saved) •{" "}
            <span className="text-emerald-400">
              {bills.length} Billed (₹{totalAllBilled.toLocaleString("en-IN")} incl. GST)
            </span>{" "}
            •{" "}
            <span className="text-[#FFAC80]">
              {approvedStoresWithoutInvoice.length} Unbilled Ready
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="rounded-lg bg-white/10 px-2.5 py-1">
            Paid: ₹{totalPaid.toLocaleString("en-IN")}
          </span>
          <span className="rounded-lg bg-[#FF5800] px-2.5 py-1">
            Pending: ₹{totalPending.toLocaleString("en-IN")}
          </span>
        </div>
      </div>

      {billError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700">
          {billError}
        </div>
      )}

      {/* ROW 1: 3 MINI-RING WHITE CARDS + 1 SIGNAL ORANGE CTA CARD */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MiniRingKpiCard
          metric={String(bills.length)}
          title="Invoices"
          subtitle={`${paidBills.length} Paid`}
          ringValue={`${paidBills.length}/${bills.length}`}
          ringPercent={
            bills.length > 0
              ? Math.round((paidBills.length / bills.length) * 100)
              : 0
          }
          ringColor="#FF5800"
          ringTrackColor="#FFAC80"
          legends={[
            { label: `PAID (₹${totalPaid.toLocaleString("en-IN")})`, color: "#FF5800" },
            { label: `PENDING (₹${totalPending.toLocaleString("en-IN")})`, color: "#121214" },
          ]}
        />

        <MiniRingKpiCard
          metric={`₹${totalAllBilled.toLocaleString("en-IN")}`}
          title="Total Billed"
          subtitle={`GST ₹${totalGst.toLocaleString("en-IN")}`}
          ringValue="18%"
          ringPercent={100}
          ringColor="#121214"
          ringTrackColor="#FFAC80"
          legends={[
            { label: `SAVINGS/MO (₹${totalMonthlySavingsSecured.toLocaleString("en-IN")})`, color: "#FF5800" },
            { label: `DONE SITES (${approvedPortfolioCases.length})`, color: "#121214" },
          ]}
        />

        <MiniRingKpiCard
          metric={String(approvedStoresWithoutInvoice.length)}
          title="Unbilled"
          subtitle={`₹${potentialMonthlySavings.toLocaleString("en-IN")}/mo`}
          ringValue={String(approvedStoresWithoutInvoice.length)}
          ringPercent={
            approvedPortfolioCases.length > 0
              ? Math.round(
                  (approvedStoresWithoutInvoice.length /
                    approvedPortfolioCases.length) *
                    100
                )
              : 0
          }
          ringColor="#FF5800"
          ringTrackColor="#FFAC80"
          legends={[
            { label: `READY TO INVOICE (${approvedStoresWithoutInvoice.length})`, color: "#FF5800" },
            { label: `INVOICED (${bills.length})`, color: "#FFAC80" },
          ]}
        />

        <SignalActionKpiCard
          eyebrow="Total monthly rent savings unlocked across approved commercial stores."
          amount={`₹${totalMonthlySavingsSecured.toLocaleString("en-IN")}`}
          unit="/mo saved"
          ctaLabel={`${approvedPortfolioCases.length} Approved`}
          onClick={() => {
            if (!readOnly && approvedStoresWithoutInvoice[0]) {
              openCreateModal(approvedStoresWithoutInvoice[0]);
            }
          }}
          tone="orange"
        />
      </div>

      {/* ROW 2: INVOICE DONUT + BEFORE VS AFTER RENT COLUMNS */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-5">
          <StageDonutChart
            title="Approved Store Billing Funnel"
            subtitle={`1:1 coverage across ${approvedPortfolioCases.length} approved store(s)`}
            badgeText={`${bills.length} Invoices`}
            centerValue={`${paidBills.length}/${approvedPortfolioCases.length}`}
            centerLabel="Settled Stores"
            segments={[
              { label: "Paid / Settled", value: paidBills.length, color: "#121214" },
              { label: "Approved (Awaiting Pay)", value: approvedBillsOnly.length, color: "#FF5800" },
              { label: "Auto Submitted", value: autoSubmittedBills.length, color: "#FFAC80" },
              { label: "Unbilled Approved Sites", value: approvedStoresWithoutInvoice.length, color: "#D1D5DB" },
            ]}
          />
        </div>

        <div className="xl:col-span-7">
          <VerticalRentColumnChart
            title="Approved Portfolio: Before vs After Rent"
            badgeText={`Saved ₹${(totalBeforeRentApproved - totalAfterRentApproved).toLocaleString("en-IN")}/mo`}
            items={approvedPortfolioCases.slice(0, 8).map((c) => ({
              id: c.id,
              code: c.propertyCode,
              label: c.clientName,
              beforeRent: c.currentRent,
              afterRent: c.agreedRent ?? c.currentRent,
              isApproved: true,
            }))}
            emptyText="Approved store rent comparisons appear here once a store is finalized."
          />
        </div>
      </div>

      {/* Approved Stores Ready for Accounts Rate-Based Invoicing */}
      {!readOnly && approvedStoresWithoutInvoice.length > 0 && (
        <div className="rounded-2xl bg-white border-2 border-[#F15A24]/40 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                Ready for Accounts Invoicing
              </span>
              <h3 className="text-base font-extrabold text-[#18181B]">
                Approved Stores Without Invoice ({approvedStoresWithoutInvoice.length})
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {approvedStoresWithoutInvoice.map((c) => {
              const tTheme = getCaseTrackTheme(c.caseTrack);
              return (
              <div
                key={c.id}
                className={`rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] ${tTheme.borderClass} p-4 flex items-center justify-between gap-3`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="font-mono text-xs font-bold"
                      style={{ color: tTheme.hex }}
                    >
                      {c.propertyCode} • {c.approvedPercent ?? 0}% saved
                    </span>
                    <CaseTrackBadge
                      track={c.caseTrack}
                      daysToExpiry={c.daysToExpiry}
                    />
                  </div>
                  <div className="font-bold text-[#18181B] text-sm mt-1">
                    {c.clientName}
                  </div>
                  <div className="text-xs text-[#52525B]">
                    Existing ₹{c.currentRent.toLocaleString("en-IN")} → Approved ₹
                    {(c.agreedRent ?? c.targetRent).toLocaleString("en-IN")}
                  </div>
                </div>
                <button
                  onClick={() => openCreateModal(c)}
                  className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Make Invoice
                </button>
              </div>
            );
            })}
          </div>
        </div>
      )}

      {/* Existing Invoices List */}
      <div className="space-y-3">
        {bills.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-10 text-center text-sm text-[#52525B]">
            No invoices created yet. Once a store is Approved, Accounts can
            generate or customize invoices by rate here.
          </div>
        ) : (
          bills.map((b) => {
            const matchedCase = cases.find((c) => c.id === b.caseId);
            const tTheme = matchedCase
              ? getCaseTrackTheme(matchedCase.caseTrack)
              : null;
            return (
            <div
              key={b.id}
              className={`rounded-2xl bg-white border border-[#E5E7EB] ${
                tTheme ? tTheme.borderClass : ""
              } p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#FF5800]/40 transition`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg font-mono text-xs font-bold bg-[#121214] text-[#FFAC80] px-2.5 py-0.5">
                    {b.billNumber}
                  </span>
                  <span
                    className="font-mono text-xs font-bold"
                    style={{ color: tTheme?.hex || "#FF5800" }}
                  >
                    {b.propertyCode}
                  </span>
                  {matchedCase && (
                    <CaseTrackBadge
                      track={matchedCase.caseTrack}
                      daysToExpiry={matchedCase.daysToExpiry}
                    />
                  )}
                  <span
                    className={`rounded-full text-[11px] font-bold px-2.5 py-0.5 uppercase ${
                      b.status === "PAID"
                        ? "bg-emerald-100 text-emerald-700"
                        : b.status === "APPROVED"
                        ? "bg-[#121214] text-white"
                        : "bg-[#FF5800] text-white"
                    }`}
                  >
                    {b.status.replace("_", " ")}
                  </span>
                </div>

                <h3 className="text-lg font-extrabold text-[#18181B]">
                  {b.clientName}
                </h3>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B]">
                  <span>Vendor: {b.negotiatorName}</span>
                  <span>
                    Basis:{" "}
                    {b.rateType === "SIX_MONTH_SAVINGS_FEE"
                      ? `Total Saving × 6 Mos (${b.rateValue}%)`
                      : b.rateType === "FIXED_FEE"
                      ? `Fixed ₹${b.rateValue}`
                      : `${b.rateValue}% (${
                          b.rateType === "ANNUAL_SAVINGS_PCT"
                            ? "Annual"
                            : "Monthly"
                        } Savings)`}
                  </span>
                  <span>
                    Revised From:{" "}
                    <strong className="text-[#18181B]">
                      {b.revisedRentFrom ||
                        matchedCase?.revisedRentEffectiveDate ||
                        "Immediate"}
                    </strong>
                  </span>
                  <span>GST: {b.gstPercent}%</span>
                  <span className="inline-flex items-center gap-1 text-gray-500">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(b.submittedAt).toLocaleDateString("en-IN")}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-t border-[#E5E7EB] lg:border-t-0 pt-3 lg:pt-0">
                <div className="rounded-xl bg-[#FAFAFB] px-4 py-2.5 text-left sm:text-right border border-[#E5E7EB]">
                  <div className="text-[11px] text-[#52525B]">
                    6-Mo Saving Fee ₹{b.commissionAmount.toLocaleString("en-IN")} + Legal ₹
                    {(b.legalCharges ?? b.conveyanceFee).toLocaleString("en-IN")} + GST ₹
                    {b.gstAmount.toLocaleString("en-IN")}
                  </div>
                  <div className="text-xl font-extrabold text-[#18181B] tabular-nums flex items-center sm:justify-end gap-0.5">
                    <IndianRupee className="w-4 h-4 text-[#F15A24]" />
                    {b.totalBillAmount.toLocaleString("en-IN")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/bills/${b.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl px-3 py-2 text-xs font-bold bg-[#F3F4F6] border border-[#E5E7EB] hover:border-[#18181B] text-[#18181B] inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#F15A24]" />
                    Invoice PDF
                  </a>
                  {!readOnly && b.status !== "PAID" && (
                    <button
                      onClick={() => openEditRateModal(b)}
                      className="rounded-xl bg-white border border-[#E5E7EB] hover:border-[#F15A24] text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Calculator className="w-3.5 h-3.5 text-[#F15A24]" />
                      Edit Rate
                    </button>
                  )}
                  {!readOnly && b.status === "AUTO_SUBMITTED" && (
                    <button
                      disabled={updatingId === b.id}
                      onClick={() => handleStatusChange(b.id, "APPROVED")}
                      className="rounded-xl bg-[#18181B] hover:bg-black text-white px-3.5 py-2 text-xs font-bold"
                    >
                      Approve
                    </button>
                  )}
                  {!readOnly && b.status !== "PAID" && (
                    <button
                      disabled={updatingId === b.id}
                      onClick={() => handleStatusChange(b.id, "PAID")}
                      className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Paid
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
          })
        )}
      </div>

      {/* RATE-BASED INVOICE MODAL */}
      {(creatingForCase || editingBill) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-md w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden">
            <div className="bg-[#F15A24] text-white p-5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/85">
                  Accounts Rate Calculator
                </span>
                <h3 className="text-lg font-extrabold">
                  {creatingForCase
                    ? `Make Invoice — ${creatingForCase.propertyCode}`
                    : `Edit Rate — ${editingBill?.billNumber}`}
                </h3>
              </div>
              <button
                onClick={() => {
                  setCreatingForCase(null);
                  setEditingBill(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveInvoiceRate}
              className="p-5 space-y-3 text-xs"
            >
              <div className="rounded-xl bg-drox-cloud p-3 flex justify-between">
                <span>Saving × 6 Months:</span>
                <strong className="tabular-nums">
                  ₹{activeSavings.sixMonth.toLocaleString("en-IN")} (₹
                  {activeSavings.monthly.toLocaleString("en-IN")}/mo × 6)
                </strong>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Billing Basis
                  </label>
                  <select
                    value={rateType}
                    onChange={(e) =>
                      setRateType(e.target.value as InvoiceRateType)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  >
                    <option value="SIX_MONTH_SAVINGS_FEE">
                      Total Saving × 6 Months
                    </option>
                    <option value="ANNUAL_SAVINGS_PCT">
                      % of Annual Rent Savings
                    </option>
                    <option value="MONTHLY_SAVINGS_PCT">
                      % of Monthly Rent Savings
                    </option>
                    <option value="FIXED_FEE">Fixed Flat Rate (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Revised Rent Effective From
                  </label>
                  <input
                    type="text"
                    value={revisedRentFrom}
                    onChange={(e) => setRevisedRentFrom(e.target.value)}
                    placeholder="e.g., Jan 2027"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    {rateType === "FIXED_FEE"
                      ? "Flat Fee (₹)"
                      : rateType === "SIX_MONTH_SAVINGS_FEE"
                      ? "6-Mo Weight (%)"
                      : "Rate (%)"}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={rateValue}
                    onChange={(e) => setRateValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Legal Charges (₹)
                  </label>
                  <input
                    type="number"
                    value={legalCharges}
                    onChange={(e) => setLegalCharges(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    GST (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-drox-graphite mb-1">
                  Invoice Notes / Rate Remarks
                </label>
                <input
                  type="text"
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200"
                />
              </div>

              <div className="rounded-2xl bg-drox-ink text-white p-4 space-y-1">
                <div className="flex justify-between text-gray-300">
                  <span>Savings Settlement Fee:</span>
                  <span>₹{liveCalc.base.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-gray-300">
                  <span>Legal &amp; Document Charges:</span>
                  <span>₹{liveCalc.legal.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-gray-300">
                  <span>GST ({gstPercent}% — CGST+SGST):</span>
                  <span>₹{liveCalc.gstAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-drox-peach pt-1 border-t border-white/10">
                  <span>Total Payable Invoice:</span>
                  <span>₹{liveCalc.total.toLocaleString("en-IN")}</span>
                </div>
              </div>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreatingForCase(null);
                    setEditingBill(null);
                  }}
                  className="px-4 py-2 font-semibold text-drox-graphite"
                >
                  Cancel
                </button>
                <button
                  disabled={savingRate}
                  type="submit"
                  className="rounded-xl bg-drox-orange hover:bg-drox-orange-hover text-white px-5 py-2 font-bold drox-orange-glow"
                >
                  {savingRate ? "Saving Invoice..." : "Save & Generate Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
