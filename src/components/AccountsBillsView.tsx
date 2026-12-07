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
import { TriangleCluster } from "./DroxcareLogo";
import {
  AutoBill,
  InvoiceRateType,
  NegotiationCase,
} from "@/types/portal";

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

  // Rate-based Invoice builder state
  const [rateType, setRateType] =
    useState<InvoiceRateType>("ANNUAL_SAVINGS_PCT");
  const [rateValue, setRateValue] = useState<string>("10");
  const [conveyanceFee, setConveyanceFee] = useState<string>("500");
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
    setRateType("ANNUAL_SAVINGS_PCT");
    setRateValue("10");
    setConveyanceFee("500");
    setGstPercent("18");
    setInvoiceNotes(
      `Invoice for ${c.propertyCode} (${c.approvedPercent ?? 0}% rent approved)`
    );
  };

  const openEditRateModal = (b: AutoBill) => {
    setEditingBill(b);
    setCreatingForCase(null);
    setRateType(b.rateType || "ANNUAL_SAVINGS_PCT");
    setRateValue(String(b.rateValue ?? 10));
    setConveyanceFee(String(b.conveyanceFee ?? 500));
    setGstPercent(String(b.gstPercent ?? 18));
    setInvoiceNotes(b.invoiceNotes || "");
  };

  const activeSavings = useMemo(() => {
    if (editingBill) {
      return {
        monthly: editingBill.monthlySavings,
        annual: editingBill.annualSavings,
      };
    }
    if (creatingForCase) {
      const agreed =
        creatingForCase.agreedRent ?? creatingForCase.targetRent;
      const monthly = Math.max(0, creatingForCase.currentRent - agreed);
      return { monthly, annual: monthly * 12 };
    }
    return { monthly: 0, annual: 0 };
  }, [editingBill, creatingForCase]);

  const liveCalc = useMemo(() => {
    const rv = Number(rateValue) || 0;
    const conv = Number(conveyanceFee) || 0;
    const gstPct = Number(gstPercent) || 0;
    let base = 0;
    if (rateType === "ANNUAL_SAVINGS_PCT") {
      base = Math.round((activeSavings.annual * rv) / 100);
    } else if (rateType === "MONTHLY_SAVINGS_PCT") {
      base = Math.round((activeSavings.monthly * rv) / 100);
    } else {
      base = Math.round(rv);
    }
    const subtotal = base + Math.round(conv);
    const gstAmount = Math.round((subtotal * gstPct) / 100);
    const total = subtotal + gstAmount;
    return { base, gstAmount, total };
  }, [activeSavings, rateType, rateValue, conveyanceFee, gstPercent]);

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
            conveyanceFee: Number(conveyanceFee) || 0,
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
            conveyanceFee: Number(conveyanceFee) || 0,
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

  return (
    <div className="space-y-6 animate-fade-up">
      {billError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700">
          {billError}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="drox-contrast-card drox-tri-pattern-dark rounded-3xl p-5 text-white relative overflow-hidden flex flex-col justify-between">
          <TriangleCluster tone="light" className="w-20 h-12 absolute -right-1 -bottom-1 opacity-75" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-drox-peach">
              <span className="inline-block w-0 h-0 border-y-[4px] border-y-transparent border-l-[6px] border-l-[#FF5800]" />
              Total Billed
            </span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold">
              {bills.length} Invoices
            </span>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-extrabold tabular-nums">
              ₹{totalAllBilled.toLocaleString("en-IN")}
            </div>
            <p className="text-xs text-white/80 mt-1">
              Includes ₹{totalGst.toLocaleString("en-IN")} GST across rates
            </p>
          </div>
        </div>

        <div className="drox-orange-card rounded-3xl p-5 text-white relative overflow-hidden flex flex-col justify-between">
          <TriangleCluster tone="light" className="w-20 h-12 absolute right-0 bottom-0 opacity-75" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/90">
              <TrendingUp className="w-3.5 h-3.5" />
              Ready to Invoice
            </span>
            <span className="rounded-full bg-black/20 px-2.5 py-0.5 text-[10px] font-bold">
              Rate Builder
            </span>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-extrabold tabular-nums">
              {approvedStoresWithoutInvoice.length} Stores
            </div>
            <p className="text-xs text-white/90 mt-1 font-semibold">
              ₹{potentialMonthlySavings.toLocaleString("en-IN")}/mo rent savings
            </p>
          </div>
        </div>

        <div className="drox-glass-surface rounded-3xl p-5 relative overflow-hidden flex flex-col justify-between">
          <TriangleCluster tone="orange" className="w-16 h-10 absolute right-1 top-1 opacity-55" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-drox-ink">
              <span className="inline-block w-0 h-0 border-y-[4px] border-y-transparent border-l-[6px] border-l-[#FF5800]" />
              Pending Payout
            </span>
            <Clock className="w-4 h-4 text-drox-orange" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-extrabold text-drox-orange tabular-nums">
              ₹{totalPending.toLocaleString("en-IN")}
            </div>
            <p className="text-xs text-drox-graphite mt-1 font-semibold">
              {pendingBills.length} awaiting disbursement
            </p>
          </div>
        </div>

        <div className="drox-glass-surface rounded-3xl p-5 relative overflow-hidden flex flex-col justify-between">
          <TriangleCluster tone="dark" className="w-16 h-10 absolute right-1 top-1 opacity-40" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-drox-ink">
              <span className="inline-block w-0 h-0 border-y-[4px] border-y-transparent border-l-[6px] border-l-[#121214]" />
              Disbursed / Paid
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
              ₹{totalPaid.toLocaleString("en-IN")}
            </div>
            <p className="text-xs text-drox-graphite mt-1 font-semibold">
              {paidBills.length} settled invoices
            </p>
          </div>
        </div>
      </div>

      {/* Approved Stores Ready for Accounts Rate-Based Invoicing */}
      {!readOnly && approvedStoresWithoutInvoice.length > 0 && (
        <div className="drox-glass-surface rounded-3xl p-5 space-y-3 border-2 border-drox-orange/40">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-drox-orange">
                Ready for Accounts Invoicing
              </span>
              <h3 className="text-base font-extrabold text-drox-ink">
                Approved Stores Without Invoice ({approvedStoresWithoutInvoice.length})
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {approvedStoresWithoutInvoice.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl bg-white/80 border border-white p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-mono text-xs font-bold text-drox-orange">
                    {c.propertyCode} • {c.approvedPercent ?? 0}% saved
                  </div>
                  <div className="font-bold text-drox-ink text-sm">
                    {c.clientName}
                  </div>
                  <div className="text-xs text-drox-graphite">
                    Existing ₹{c.currentRent.toLocaleString("en-IN")} → Approved
                    ₹{(c.agreedRent ?? c.targetRent).toLocaleString("en-IN")}
                  </div>
                </div>
                <button
                  onClick={() => openCreateModal(c)}
                  className="rounded-xl bg-drox-orange hover:bg-drox-orange-hover text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 drox-orange-glow"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Make Invoice
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing Invoices List */}
      <div className="space-y-3">
        {bills.length === 0 ? (
          <div className="drox-glass-surface rounded-3xl p-10 text-center text-sm text-drox-graphite">
            No invoices created yet. Once a store is Approved, Accounts can
            generate or customize invoices by rate here.
          </div>
        ) : (
          bills.map((b) => (
            <div
              key={b.id}
              className="drox-glass-surface rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-drox-orange/40 transition"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg font-mono text-xs font-bold bg-drox-ink text-drox-peach px-2.5 py-0.5">
                    {b.billNumber}
                  </span>
                  <span className="font-mono text-xs font-bold text-drox-orange">
                    {b.propertyCode}
                  </span>
                  <span
                    className={`rounded-full text-[11px] font-bold px-2.5 py-0.5 uppercase ${
                      b.status === "PAID"
                        ? "bg-emerald-100 text-emerald-700"
                        : b.status === "APPROVED"
                        ? "bg-drox-ink text-white"
                        : "bg-drox-orange text-white"
                    }`}
                  >
                    {b.status.replace("_", " ")}
                  </span>
                </div>

                <h3 className="text-lg font-extrabold text-drox-ink">
                  {b.clientName}
                </h3>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-drox-graphite">
                  <span>Vendor: {b.negotiatorName}</span>
                  <span>
                    Rate:{" "}
                    {b.rateType === "FIXED_FEE"
                      ? `Fixed ₹${b.rateValue}`
                      : `${b.rateValue}% (${
                          b.rateType === "ANNUAL_SAVINGS_PCT"
                            ? "Annual"
                            : "Monthly"
                        } Savings)`}
                  </span>
                  <span>GST: {b.gstPercent}%</span>
                  <span className="inline-flex items-center gap-1 text-gray-500">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(b.submittedAt).toLocaleDateString("en-IN")}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-t border-gray-200/70 lg:border-t-0 pt-3 lg:pt-0">
                <div className="rounded-xl bg-white/75 px-4 py-2.5 text-left sm:text-right border border-white">
                  <div className="text-[11px] text-drox-graphite">
                    Fee ₹{b.commissionAmount.toLocaleString("en-IN")} + Conv. ₹
                    {b.conveyanceFee} + GST ₹{b.gstAmount.toLocaleString("en-IN")}
                  </div>
                  <div className="text-xl font-extrabold text-drox-ink tabular-nums flex items-center sm:justify-end gap-0.5">
                    <IndianRupee className="w-4 h-4 text-drox-orange" />
                    {b.totalBillAmount.toLocaleString("en-IN")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/bills/${b.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl px-3 py-2 text-xs font-bold bg-white border border-gray-200 hover:border-drox-ink text-drox-ink inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-drox-orange" />
                    Invoice PDF
                  </a>
                  {!readOnly && b.status !== "PAID" && (
                    <button
                      onClick={() => openEditRateModal(b)}
                      className="rounded-xl bg-white border border-gray-200 hover:border-drox-orange text-drox-ink px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Calculator className="w-3.5 h-3.5 text-drox-orange" />
                      Edit Rate
                    </button>
                  )}
                  {!readOnly && b.status === "AUTO_SUBMITTED" && (
                    <button
                      disabled={updatingId === b.id}
                      onClick={() => handleStatusChange(b.id, "APPROVED")}
                      className="rounded-xl bg-drox-ink hover:bg-black text-white px-3.5 py-2 text-xs font-bold"
                    >
                      Approve
                    </button>
                  )}
                  {!readOnly && b.status !== "PAID" && (
                    <button
                      disabled={updatingId === b.id}
                      onClick={() => handleStatusChange(b.id, "PAID")}
                      className="rounded-xl bg-drox-orange hover:bg-drox-orange-hover text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Paid
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* RATE-BASED INVOICE MODAL */}
      {(creatingForCase || editingBill) && (
        <div className="fixed inset-0 z-50 bg-drox-ink/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white/95 backdrop-blur-2xl text-drox-ink max-w-md w-full rounded-3xl shadow-2xl border border-white overflow-hidden animate-fade-up">
            <div className="drox-orange-card text-white p-5 flex items-center justify-between">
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
                <span>Monthly Rent Saved:</span>
                <strong className="tabular-nums">
                  ₹{activeSavings.monthly.toLocaleString("en-IN")}/mo (₹
                  {activeSavings.annual.toLocaleString("en-IN")}/yr)
                </strong>
              </div>

              <div>
                <label className="block font-bold text-drox-graphite mb-1">
                  Rate Basis
                </label>
                <select
                  value={rateType}
                  onChange={(e) =>
                    setRateType(e.target.value as InvoiceRateType)
                  }
                  className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                >
                  <option value="ANNUAL_SAVINGS_PCT">
                    % of Annual Rent Savings
                  </option>
                  <option value="MONTHLY_SAVINGS_PCT">
                    % of Monthly Rent Savings
                  </option>
                  <option value="FIXED_FEE">Fixed Flat Rate (₹)</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    {rateType === "FIXED_FEE" ? "Flat Fee (₹)" : "Rate (%)"}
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
                    Conveyance (₹)
                  </label>
                  <input
                    type="number"
                    value={conveyanceFee}
                    onChange={(e) => setConveyanceFee(e.target.value)}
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
                  <span>Base Fee:</span>
                  <span>₹{liveCalc.base.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-gray-300">
                  <span>GST ({gstPercent}%):</span>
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
