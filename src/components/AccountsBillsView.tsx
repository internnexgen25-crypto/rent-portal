"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  IndianRupee,
  FileText,
  CheckCircle2,
  Clock,
  Calculator,
  X,
  Plus,
  Download,
  Eye,
  CreditCard,
  Layers,
  BadgePercent,
  Scale,
  Trash2,
  Pencil,
} from "lucide-react";
import {
  AppSettingsData,
  AutoBill,
  BillStatus,
  InvoiceRateType,
  LegalInvoiceItem,
  NegotiationCase,
  UserRole,
} from "@/types/portal";
import { BILLING_STATUS_LABELS, formatDateIN } from "@/lib/constants";
import { exportPortfolioExcel } from "@/lib/exportExcel";
import {
  MiniRingKpiCard,
  SignalActionKpiCard,
  StageDonutChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import { BillingStatusBadge, CaseTrackBadge, getCaseTrackTheme } from "./StatusBadge";
import PdfPreviewModal from "./PdfPreviewModal";
import { generateNextLegalInvoiceNumber } from "@/lib/legalInvoices";

interface AccountsBillsViewProps {
  bills: AutoBill[];
  cases: NegotiationCase[];
  onRefresh: () => Promise<void>;
  readOnly?: boolean;
  role?: UserRole;
  settings?: AppSettingsData;
}

export function AccountsBillsView({
  bills,
  cases,
  onRefresh,
  readOnly = false,
  role = "ADMIN",
  settings,
}: AccountsBillsViewProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingBill, setEditingBill] = useState<AutoBill | null>(null);
  const [creatingForCase, setCreatingForCase] =
    useState<NegotiationCase | null>(null);
  const [consolidateIds, setConsolidateIds] = useState<string[]>([]);
  const [consolidateOpen, setConsolidateOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [previewBillPdf, setPreviewBillPdf] = useState<{ url: string; title: string } | null>(null);
  const [billingTab, setBillingTab] = useState<"COMMERCIAL" | "LEGAL">(
    "COMMERCIAL",
  );
  const [legalInvoices, setLegalInvoices] = useState<LegalInvoiceItem[]>([]);
  const [legalLoading, setLegalLoading] = useState(false);
  const [legalError, setLegalError] = useState<string | null>(null);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [editingLegal, setEditingLegal] = useState<LegalInvoiceItem | null>(
    null,
  );
  const [legalSaving, setLegalSaving] = useState(false);
  const [legalSearch, setLegalSearch] = useState("");
  const [legalStatusFilter, setLegalStatusFilter] = useState("ALL");
  const [legalForm, setLegalForm] = useState({
    invoiceNumber: "",
    caseId: "",
    stampDutyFee: "16000",
    registrationFee: "10006",
    redCrossFee: "1500",
    otherReceiptedFee: "0",
    legalFee: "15000",
    otherNonReceiptedFee: "0",
    gstPercent: "0",
    dueDate: "",
    status: "GENERATED" as LegalInvoiceItem["status"],
    notes: "",
  });

  const fetchLegalInvoices = useCallback(async () => {
    if (role === "VENDOR") return;
    setLegalLoading(true);
    try {
      const res = await fetch("/api/legal-invoices");
      if (res.ok) {
        const data = await res.json();
        setLegalInvoices(
          Array.isArray(data.legalInvoices) ? data.legalInvoices : [],
        );
      }
    } catch {
      // ignore transient fetch error
    } finally {
      setLegalLoading(false);
    }
  }, [role]);

  useEffect(() => {
    fetchLegalInvoices();
  }, [fetchLegalInvoices]);

  const extractSiteStampDuty = useCallback((site?: NegotiationCase | null) => {
    if (!site?.agreementMeta) return "";
    const meta = site.agreementMeta as {
      actualStampDutyPaid?: unknown;
      stampDutyPaidInAgreement?: unknown;
    };
    const raw = String(
      meta.actualStampDutyPaid ?? meta.stampDutyPaidInAgreement ?? "",
    ).replace(/[^\d.]/g, "");
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? String(Math.round(num)) : "";
  }, []);

  const openCreateLegalInvoice = (preselectCase?: NegotiationCase) => {
    const targetCase = preselectCase ?? cases[0];
    const pulledStamp = extractSiteStampDuty(targetCase);
    const suggestedNo = generateNextLegalInvoiceNumber(
      legalInvoices.map((inv) => inv.invoiceNumber)
    );
    setEditingLegal(null);
    setLegalError(null);
    setLegalForm({
      invoiceNumber: suggestedNo,
      caseId: targetCase?.id ?? "",
      stampDutyFee: pulledStamp || "16000",
      registrationFee: "10006",
      redCrossFee: "1500",
      otherReceiptedFee: "0",
      legalFee: "15000",
      otherNonReceiptedFee: "0",
      gstPercent: "0",
      dueDate: "",
      status: "GENERATED",
      notes: "",
    });
    setLegalModalOpen(true);
  };

  const openEditLegalInvoice = (inv: LegalInvoiceItem) => {
    setEditingLegal(inv);
    setLegalError(null);
    setLegalForm({
      invoiceNumber: inv.invoiceNumber,
      caseId: inv.caseId,
      stampDutyFee: String(inv.stampDutyFee ?? 0),
      registrationFee: String(inv.registrationFee ?? 0),
      redCrossFee: String(inv.redCrossFee ?? 0),
      otherReceiptedFee: String(inv.otherReceiptedFee ?? 0),
      legalFee: String(inv.legalFee ?? 15000),
      otherNonReceiptedFee: String(inv.otherNonReceiptedFee ?? 0),
      gstPercent: String(inv.gstPercent ?? 0),
      dueDate: inv.dueDate ? String(inv.dueDate).slice(0, 10) : "",
      status: inv.status,
      notes: inv.notes ?? "",
    });
    setLegalModalOpen(true);
  };

  const legalLiveTotals = useMemo(() => {
    const stampDuty = Math.max(0, Number(legalForm.stampDutyFee) || 0);
    const registration = Math.max(0, Number(legalForm.registrationFee) || 0);
    const redCross = Math.max(0, Number(legalForm.redCrossFee) || 0);
    const otherReceipted = Math.max(0, Number(legalForm.otherReceiptedFee) || 0);
    const receiptedTotal = stampDuty + registration + redCross + otherReceipted;

    const legalFee = Math.max(0, Number(legalForm.legalFee) || 0);
    const otherNonReceipted = Math.max(
      0,
      Number(legalForm.otherNonReceiptedFee) || 0,
    );
    const nonReceiptedTotal = legalFee + otherNonReceipted;

    const gstPercent = Math.max(0, Number(legalForm.gstPercent) || 0);
    const gstAmount = Math.round((nonReceiptedTotal * gstPercent) / 100);
    const totalAmount = receiptedTotal + nonReceiptedTotal + gstAmount;
    return { receiptedTotal, nonReceiptedTotal, gstAmount, totalAmount };
  }, [legalForm]);

  const handleSaveLegalInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setLegalSaving(true);
    setLegalError(null);
    try {
      const payload = {
        invoiceNumber: legalForm.invoiceNumber.trim() || undefined,
        caseId: legalForm.caseId,
        stampDutyFee: Number(legalForm.stampDutyFee) || 0,
        registrationFee: Number(legalForm.registrationFee) || 0,
        redCrossFee: Number(legalForm.redCrossFee) || 0,
        otherReceiptedFee: Number(legalForm.otherReceiptedFee) || 0,
        legalFee: Number(legalForm.legalFee) || 0,
        otherNonReceiptedFee: Number(legalForm.otherNonReceiptedFee) || 0,
        gstPercent: Number(legalForm.gstPercent) || 0,
        dueDate: legalForm.dueDate || null,
        status: legalForm.status,
        notes: legalForm.notes,
      };
      const url = editingLegal
        ? `/api/legal-invoices/${editingLegal.id}`
        : "/api/legal-invoices";
      const method = editingLegal ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setLegalError(data.error || "Failed to save legal invoice");
      } else {
        setLegalModalOpen(false);
        setEditingLegal(null);
        await fetchLegalInvoices();
      }
    } catch {
      setLegalError("Network error while saving legal invoice");
    } finally {
      setLegalSaving(false);
    }
  };

  const handleLegalStatusChange = async (
    inv: LegalInvoiceItem,
    status: LegalInvoiceItem["status"],
  ) => {
    setUpdatingId(inv.id);
    setLegalError(null);
    try {
      const body: Record<string, unknown> = { status };
      if (status === "PAID") {
        body.paidAmount = inv.totalAmount;
      }
      const res = await fetch(`/api/legal-invoices/${inv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setLegalError(data.error || "Failed to update legal invoice status");
      } else {
        await fetchLegalInvoices();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteLegalInvoice = async (inv: LegalInvoiceItem) => {
    setUpdatingId(inv.id);
    setLegalError(null);
    try {
      const res = await fetch(`/api/legal-invoices/${inv.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setLegalError(data.error || "Failed to delete legal invoice");
      } else {
        await fetchLegalInvoices();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredLegalInvoices = useMemo(() => {
    const q = legalSearch.trim().toLowerCase();
    return legalInvoices.filter((inv) => {
      if (legalStatusFilter !== "ALL" && inv.status !== legalStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.propertyCode.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        (inv.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [legalInvoices, legalSearch, legalStatusFilter]);

  const legalSummary = useMemo(() => {
    let receiptedSum = 0;
    let nonReceiptedSum = 0;
    let totalSum = 0;
    let paidSum = 0;
    for (const inv of legalInvoices) {
      if (inv.status === "CANCELLED") continue;
      receiptedSum += inv.receiptedTotal;
      nonReceiptedSum += inv.nonReceiptedTotal + inv.gstAmount;
      totalSum += inv.totalAmount;
      paidSum += inv.status === "PAID" ? inv.totalAmount : inv.paidAmount;
    }
    return {
      receiptedSum,
      nonReceiptedSum,
      totalSum,
      paidSum,
      pendingSum: Math.max(0, totalSum - paidSum),
    };
  }, [legalInvoices]);

  // Payment & Adjustment Modals
  const [paymentBill, setPaymentBill] = useState<AutoBill | null>(null);
  const [payAmount, setPayAmount] = useState<string>("");
  const [payMethod, setPayMethod] = useState<string>("NEFT/RTGS");
  const [payRef, setPayRef] = useState<string>("");
  const [payNotes, setPayNotes] = useState<string>("");

  const [adjustBill, setAdjustBill] = useState<AutoBill | null>(null);
  const [adjType, setAdjType] = useState<"CREDIT_NOTE" | "DISCOUNT" | "SURCHARGE">("CREDIT_NOTE");
  const [adjAmount, setAdjAmount] = useState<string>("");
  const [adjReason, setAdjReason] = useState<string>("");

  // Rate-based Invoice builder state (Default: Total Saving x 6 Months + Legal Charges 1800)
  const [rateType, setRateType] =
    useState<InvoiceRateType>("SIX_MONTH_SAVINGS_FEE");
  const [rateValue, setRateValue] = useState<string>("100");
  const [legalCharges, setLegalCharges] = useState<string>(
    String(settings?.defaultLegalCharges ?? 1800)
  );
  const [otherCharges, setOtherCharges] = useState<string>("0");
  const [discountAmount, setDiscountAmount] = useState<string>("0");
  const [revisedRentFrom, setRevisedRentFrom] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("");
  const [gstPercent, setGstPercent] = useState<string>(
    String(settings?.defaultGstPercent ?? 18)
  );
  const [serviceEventType, setServiceEventType] = useState<string>("RENT_NEGOTIATION");
  const [invoiceNotes, setInvoiceNotes] = useState<string>("");
  const [savingRate, setSavingRate] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);

  const approvedStoresWithoutInvoice = useMemo(() => {
    const invoicedIds = new Set<string>();
    bills.forEach((b) => {
      if (b.status !== "CANCELLED") {
        invoicedIds.add(b.caseId);
        (b.consolidatedCaseIds || []).forEach((cid) => invoicedIds.add(cid));
      }
    });
    return cases.filter(
      (c) => c.stage === "APPROVED" && c.billingEligible !== false && !invoicedIds.has(c.id)
    );
  }, [cases, bills]);

  const openCreateModal = (c: NegotiationCase) => {
    setCreatingForCase(c);
    setEditingBill(null);
    setConsolidateOpen(false);
    const mSave = c.savings?.monthlySavings ?? Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent));
    const useRenewalFee =
      c.caseTrack === "LEASE_RENEWAL" &&
      (c.renewalChargeApplicable || settings?.optionalRenewalOneMonthFee) &&
      mSave === 0;
    setRateType(useRenewalFee ? "ONE_MONTH_RENEWAL_FEE" : "SIX_MONTH_SAVINGS_FEE");
    setRateValue("100");
    setLegalCharges(String(settings?.defaultLegalCharges ?? 1800));
    setOtherCharges("0");
    setDiscountAmount("0");
    setRevisedRentFrom(
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Immediate"
    );
    const defaultDue = new Date();
    defaultDue.setDate(defaultDue.getDate() + 15);
    setDueDate(defaultDue.toISOString().slice(0, 10));
    setGstPercent(String(settings?.defaultGstPercent ?? 18));
    setServiceEventType(c.caseTrack === "LEASE_RENEWAL" ? "LEASE_RENEWAL" : "RENT_NEGOTIATION");
    setInvoiceNotes(
      useRenewalFee
        ? `1-Mo Lease Renewal Fee for ${c.propertyCode}`
        : `6-Mo Rent Saving Settlement for ${c.propertyCode} (${c.approvedPercent ?? 0}% negotiated)`
    );
  };

  const openEditRateModal = (b: AutoBill) => {
    setEditingBill(b);
    setCreatingForCase(null);
    setConsolidateOpen(false);
    setRateType(b.rateType || "SIX_MONTH_SAVINGS_FEE");
    setRateValue(String(b.rateValue ?? 100));
    setLegalCharges(String(b.legalCharges ?? b.conveyanceFee ?? 1800));
    setOtherCharges(String(b.otherCharges ?? 0));
    setDiscountAmount(String(b.discountAmount ?? 0));
    setRevisedRentFrom(b.revisedRentFrom || "");
    setDueDate(b.dueDate ? b.dueDate.slice(0, 10) : "");
    setGstPercent(String(b.gstPercent ?? 18));
    setServiceEventType(b.serviceEventType || "RENT_NEGOTIATION");
    setInvoiceNotes(b.invoiceNotes || "");
  };

  const activeSavings = useMemo(() => {
    if (consolidateOpen) {
      const selected = cases.filter((c) => consolidateIds.includes(c.id));
      const monthly = selected.reduce(
        (s, c) =>
          s +
          (c.savings?.monthlySavings ??
            Math.max(0, c.currentRent - (c.agreedRent ?? c.targetRent))),
        0
      );
      return { monthly, sixMonth: monthly * 6, annual: monthly * 12 };
    }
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
      const monthly =
        creatingForCase.savings?.monthlySavings ??
        Math.max(0, creatingForCase.currentRent - agreed);
      return { monthly, sixMonth: monthly * 6, annual: monthly * 12 };
    }
    return { monthly: 0, sixMonth: 0, annual: 0 };
  }, [consolidateOpen, consolidateIds, cases, editingBill, creatingForCase]);

  const liveCalc = useMemo(() => {
    const rv = Number(rateValue) || 0;
    const leg = Number(legalCharges) || 0;
    const oth = Number(otherCharges) || 0;
    const disc = Number(discountAmount) || 0;
    const gstPct = Number(gstPercent) || 0;
    let base = 0;
    if (rateType === "SIX_MONTH_SAVINGS_FEE") {
      base = Math.round((activeSavings.sixMonth * rv) / 100);
    } else if (rateType === "ONE_MONTH_RENEWAL_FEE") {
      const oneMo = creatingForCase?.currentRent || (consolidateOpen ? cases.filter(c => consolidateIds.includes(c.id)).reduce((s, c) => s + c.currentRent, 0) : 0);
      base = Math.round((oneMo * rv) / 100);
    } else if (rateType === "ANNUAL_SAVINGS_PCT") {
      base = Math.round((activeSavings.annual * rv) / 100);
    } else if (rateType === "MONTHLY_SAVINGS_PCT") {
      base = Math.round((activeSavings.monthly * rv) / 100);
    } else {
      base = Math.round(rv);
    }
    const subtotal = Math.max(0, base + Math.round(leg) + Math.round(oth) - Math.round(disc));
    const gstAmount = Math.round((subtotal * gstPct) / 100);
    const total = subtotal + gstAmount;
    return { base, legal: Math.round(leg), oth: Math.round(oth), disc: Math.round(disc), gstAmount, total };
  }, [activeSavings, rateType, rateValue, legalCharges, otherCharges, discountAmount, gstPercent, creatingForCase, consolidateOpen, consolidateIds, cases]);

  const handleSaveInvoiceRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBillError(null);
    setSavingRate(true);
    try {
      if (creatingForCase || consolidateOpen) {
        const res = await fetch("/api/bills", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseId: creatingForCase?.id,
            caseIds: consolidateOpen ? consolidateIds : undefined,
            rateType,
            rateValue: Number(rateValue) || 0,
            legalCharges: Number(legalCharges) || 0,
            otherCharges: Number(otherCharges) || 0,
            discountAmount: Number(discountAmount) || 0,
            revisedRentFrom: revisedRentFrom.trim(),
            dueDate: dueDate || undefined,
            gstPercent: Number(gstPercent) || 0,
            serviceEventType: consolidateOpen ? "CONSOLIDATED" : serviceEventType,
            status: "AUTO_SUBMITTED",
            invoiceNotes,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setBillError(data?.error || "Could not create invoice.");
          return;
        }
        setCreatingForCase(null);
        setConsolidateOpen(false);
        setConsolidateIds([]);
        await onRefresh();
      } else if (editingBill) {
        const res = await fetch(`/api/bills/${editingBill.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rateType,
            rateValue: Number(rateValue) || 0,
            legalCharges: Number(legalCharges) || 0,
            otherCharges: Number(otherCharges) || 0,
            discountAmount: Number(discountAmount) || 0,
            revisedRentFrom: revisedRentFrom.trim(),
            dueDate: dueDate || undefined,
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

  const handleStatusChange = async (billId: string, status: BillStatus) => {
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

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentBill || !(Number(payAmount) > 0)) return;
    setBillError(null);
    setSavingRate(true);
    try {
      const res = await fetch(`/api/bills/${paymentBill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment: {
            amount: Number(payAmount),
            method: payMethod,
            referenceNo: payRef,
            notes: payNotes,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBillError(data?.error || "Could not record payment.");
        return;
      }
      setPaymentBill(null);
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      await onRefresh();
    } finally {
      setSavingRate(false);
    }
  };

  const handleRecordAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBill || !(Number(adjAmount) > 0) || !adjReason.trim()) return;
    setBillError(null);
    setSavingRate(true);
    try {
      const res = await fetch(`/api/bills/${adjustBill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adjustment: {
            adjustmentType: adjType,
            amount: Number(adjAmount),
            reason: adjReason.trim(),
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setBillError(data?.error || "Could not record billing adjustment.");
        return;
      }
      setAdjustBill(null);
      setAdjAmount("");
      setAdjReason("");
      await onRefresh();
    } finally {
      setSavingRate(false);
    }
  };

  const isVendor = role === "VENDOR";
  const isAdminOrAccounts = role === "ADMIN" || role === "ACCOUNTS";
  const paidBills = bills.filter((b) => b.status === "PAID");
  const pendingBills = bills.filter(
    (b) => b.status !== "PAID" && b.status !== "CANCELLED"
  );
  const partialBills = bills.filter((b) => b.status === "PARTIALLY_PAID");
  const totalPaid = bills.reduce((acc, b) => acc + (b.paidAmount || 0), 0);
  const totalAllBilled = bills
    .filter((b) => b.status !== "CANCELLED")
    .reduce((acc, b) => acc + b.totalBillAmount, 0);
  const totalPending = Math.max(0, totalAllBilled - totalPaid);
  const filteredBills = bills.filter(
    (b) => statusFilter === "ALL" || b.status === statusFilter
  );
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
            {isVendor
              ? "Vendor Settlement & Payout Command (Monthly Rent Saved × 3 Mos)"
              : "One-Sight Settlement & GST Billing Command"}
          </div>
          <div className="text-xs sm:text-sm font-bold text-white">
            {approvedPortfolioCases.length} Approved Stores (₹
            {totalMonthlySavingsSecured.toLocaleString("en-IN")}/mo saved) •{" "}
            <span className="text-emerald-400">
              {bills.length} {isVendor ? "Payouts" : "Billed"} (₹{totalAllBilled.toLocaleString("en-IN")}{isVendor ? " 3× basis" : " incl. GST"})
            </span>{" "}
            •{" "}
            <span className="text-[#FFAC80]">
              {approvedStoresWithoutInvoice.length} {isVendor ? "Pending Payout" : "Unbilled Ready"}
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

      {role !== "VENDOR" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-gray-200 p-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBillingTab("COMMERCIAL")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                billingTab === "COMMERCIAL"
                  ? "bg-[#18181B] text-white shadow-sm"
                  : "text-drox-graphite hover:bg-gray-100"
              }`}
            >
              <IndianRupee className="w-4 h-4 text-[#FF5800]" />
              Commercial &amp; Rent Savings Invoices
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  billingTab === "COMMERCIAL"
                    ? "bg-white/15 text-white"
                    : "bg-gray-200 text-drox-ink"
                }`}
              >
                {bills.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setBillingTab("LEGAL")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                billingTab === "LEGAL"
                  ? "bg-[#FF5800] text-white shadow-sm"
                  : "text-drox-graphite hover:bg-orange-50"
              }`}
            >
              <Scale className="w-4 h-4" />
              Invoice (Govt &amp; Legal Fees)
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  billingTab === "LEGAL"
                    ? "bg-white/20 text-white"
                    : "bg-orange-100 text-[#FF5800]"
                }`}
              >
                {legalInvoices.length}
              </span>
            </button>
          </div>

          {billingTab === "LEGAL" && !readOnly && (
            <button
              type="button"
              onClick={() => openCreateLegalInvoice()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] hover:bg-black text-white px-4 py-2.5 text-xs font-extrabold transition shadow-sm"
            >
              <Plus className="w-4 h-4 text-[#FF5800]" />
              Make Invoice
            </button>
          )}
        </div>
      )}

      {(role === "VENDOR" || billingTab === "COMMERCIAL") && (
      <>
      {/* ROW 1: 3 MINI-RING WHITE CARDS + 1 SIGNAL ORANGE CTA CARD */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MiniRingKpiCard
          metric={String(bills.length)}
          title={isVendor ? "Payout Statements" : "Invoices"}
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
          title={isVendor ? "Total Vendor Payout (3×)" : "Total Billed"}
          subtitle={isVendor ? "Basis: 3 × Monthly Saved" : `GST ₹${totalGst.toLocaleString("en-IN")}`}
          ringValue={isVendor ? "3×" : "18%"}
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
          title={isVendor ? "Pending Payout" : "Unbilled"}
          subtitle={isVendor ? `₹${(potentialMonthlySavings * 3).toLocaleString("en-IN")} (3×)` : `₹${potentialMonthlySavings.toLocaleString("en-IN")}/mo`}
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
            { label: `READY (${approvedStoresWithoutInvoice.length})`, color: "#FF5800" },
            { label: `STATEMENTED (${bills.length})`, color: "#FFAC80" },
          ]}
        />

        <SignalActionKpiCard
          eyebrow={
            isVendor
              ? `Vendor Charge Formula: Monthly Rent Saved × 3 Months (₹${totalMonthlySavingsSecured.toLocaleString("en-IN")}/mo)`
              : "Total monthly rent savings unlocked across approved commercial stores."
          }
          amount={
            isVendor
              ? `₹${(totalMonthlySavingsSecured * 3).toLocaleString("en-IN")}`
              : `₹${totalMonthlySavingsSecured.toLocaleString("en-IN")}`
          }
          unit={isVendor ? "3× vendor payout" : "/mo saved"}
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
              { label: "Paid / Settled", value: paidBills.length, color: "#059669" },
              { label: "Partially Paid", value: partialBills.length, color: "#2563EB" },
              { label: "Pending Collection", value: pendingBills.length - partialBills.length, color: "#FF5800" },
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                Ready for Accounts Invoicing ({approvedStoresWithoutInvoice.length})
              </span>
              <h3 className="text-base font-extrabold text-[#18181B]">
                Approved Stores Without Invoice — Single or Consolidated Billing
              </h3>
            </div>
            {approvedStoresWithoutInvoice.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (consolidateIds.length < 2) {
                      setConsolidateIds(approvedStoresWithoutInvoice.map((c) => c.id));
                    }
                    setConsolidateOpen(true);
                    setCreatingForCase(null);
                    setEditingBill(null);
                    setRateType("SIX_MONTH_SAVINGS_FEE");
                    setRateValue("100");
                    setLegalCharges(
                      String(
                        (settings?.defaultLegalCharges ?? 1800) *
                        (consolidateIds.length || approvedStoresWithoutInvoice.length)
                      )
                    );
                    setOtherCharges("0");
                    setDiscountAmount("0");
                    setGstPercent(String(settings?.defaultGstPercent ?? 18));
                    setInvoiceNotes("Consolidated Multi-Site Billing Invoice");
                  }}
                  className="rounded-xl bg-[#121214] hover:bg-black text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5 text-[#FFAC80]" />
                  Consolidated Invoice ({consolidateIds.length || "All"})
                </button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {approvedStoresWithoutInvoice.map((c) => {
              const tTheme = getCaseTrackTheme(c.caseTrack);
              const checked = consolidateIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  className={`rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] ${tTheme.borderClass} p-4 flex items-center justify-between gap-3`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setConsolidateIds((prev) =>
                          e.target.checked
                            ? [...prev, c.id]
                            : prev.filter((id) => id !== c.id)
                        )
                      }
                      className="mt-1 accent-[#FF5800]"
                      title="Select for consolidated invoice"
                    />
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
                        {(c.agreedRent ?? c.targetRent).toLocaleString("en-IN")} • Portal Assigned: {formatDateIN(c.portalAssignedAt)}
                      </div>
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

      {/* Filter Bar & Excel Export */}
      <div className="rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["ALL", "All"],
              ["DRAFT", "Draft"],
              ["AUTO_SUBMITTED", "Generated"],
              ["SENT", "Sent"],
              ["PARTIALLY_PAID", "Partially Paid"],
              ["PAID", "Paid"],
              ["OVERDUE", "Overdue"],
              ["CANCELLED", "Cancelled"],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${statusFilter === val
                ? "bg-[#121214] text-white"
                : "bg-[#F4F5F7] text-[#424242] hover:text-[#121214]"
                }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            void exportPortfolioExcel({
              cases,
              bills,
              role,
              preset: "BILLING",
            })
          }
          className="rounded-xl bg-[#121214] hover:bg-black text-white px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5 text-[#FFAC80]" />
          {isVendor ? "Export Payouts (.xlsx)" : "Export Billing Workbook (.xlsx)"}
        </button>
      </div>

      {/* Existing Invoices List */}
      <div className="space-y-3">
        {filteredBills.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-10 text-center text-sm text-[#52525B]">
            No invoices matching the active filter.
          </div>
        ) : (
          filteredBills.map((b) => {
            const matchedCase = cases.find((c) => c.id === b.caseId);
            const tTheme = matchedCase
              ? getCaseTrackTheme(matchedCase.caseTrack)
              : null;
            const balanceDue = Math.max(0, b.totalBillAmount - (b.paidAmount || 0));
            const remMos =
              matchedCase?.savings?.remainingLeaseMonths ??
              matchedCase?.leaseTermMonths ??
              36;
            const leaseLeftSave =
              matchedCase?.savings?.remainingLeaseSavings ??
              b.monthlySavings * remMos;
            const legalAmt = b.legalCharges ?? b.conveyanceFee;
            const revFromText =
              b.revisedRentFrom ||
              matchedCase?.revisedRentEffectiveDate ||
              "Immediate";
            const siteQtyLabel = b.isConsolidated
              ? `${b.consolidatedCaseIds?.length || 1} sites`
              : "1 site";
            const vendorPayoutAmt =
              b.vendorFeeAmount && b.vendorFeeAmount > 0
                ? b.vendorFeeAmount
                : Math.round(b.monthlySavings * (b.vendorFeeMonths ?? 3));
            const invoiceRows: {
              title: string;
              bullet: string;
              qty: string;
              rate: string;
              total: string;
            }[] = isVendor
              ? [
                  {
                    title:
                      b.serviceEventType === "LEASE_RENEWAL"
                        ? `Vendor Lease Renewal Payout (${b.propertyCode})`
                        : `Vendor Rent Negotiation Payout (${b.propertyCode})`,
                    bullet: matchedCase
                      ? `Rent reduced ₹${matchedCase.currentRent.toLocaleString("en-IN")} → ₹${(matchedCase.agreedRent ?? matchedCase.targetRent).toLocaleString("en-IN")} (${remMos}m Lease-Left Save: ₹${leaseLeftSave.toLocaleString("en-IN")}) • Eff: ${revFromText}`
                      : `Monthly rent saving ₹${b.monthlySavings.toLocaleString("en-IN")}/mo settled • Eff: ${revFromText}`,
                    qty: `${b.vendorFeeMonths ?? 3} months`,
                    rate: `₹${b.monthlySavings.toLocaleString("en-IN")}/mo`,
                    total: `₹${vendorPayoutAmt.toLocaleString("en-IN")}`,
                  },
                ]
              : [
                {
                  title:
                    b.serviceEventType === "LEASE_RENEWAL"
                      ? `Lease Renewal Advisory Fee (${b.propertyCode})`
                      : `Rent Negotiation Advisory Fee (${b.propertyCode})`,
                  bullet: matchedCase
                    ? `Rent reduced ₹${matchedCase.currentRent.toLocaleString("en-IN")} → ₹${(matchedCase.agreedRent ?? matchedCase.targetRent).toLocaleString("en-IN")} (${remMos}m Lease-Left Save: ₹${leaseLeftSave.toLocaleString("en-IN")}) • Eff: ${revFromText}`
                    : `Monthly rent saving ₹${b.monthlySavings.toLocaleString("en-IN")}/mo settled • Eff: ${revFromText}`,
                  qty:
                    b.rateType === "SIX_MONTH_SAVINGS_FEE"
                      ? "6 months"
                      : siteQtyLabel,
                  rate:
                    b.rateType === "SIX_MONTH_SAVINGS_FEE"
                      ? `₹${b.monthlySavings.toLocaleString("en-IN")}/mo`
                      : b.rateType === "ANNUAL_SAVINGS_PCT"
                        ? `${b.rateValue}%/yr`
                        : `₹${b.commissionAmount.toLocaleString("en-IN")}`,
                  total: `₹${b.commissionAmount.toLocaleString("en-IN")}`,
                },
                {
                  title: "Legal & Documentation Charges",
                  bullet:
                    "Agreement / addendum drafting, compliance verification & portal execution",
                  qty: siteQtyLabel,
                  rate: "₹1,800/site",
                  total: `₹${legalAmt.toLocaleString("en-IN")}`,
                },
              ];
            if (!isVendor && (b.otherCharges || 0) > 0) {
              invoiceRows.push({
                title: "Other Approved Charges",
                bullet: "Additional approved stamp duty / documentation charges",
                qty: "1",
                rate: `₹${(b.otherCharges || 0).toLocaleString("en-IN")}`,
                total: `₹${(b.otherCharges || 0).toLocaleString("en-IN")}`,
              });
            }
            if (!isVendor && (b.discountAmount || 0) > 0) {
              invoiceRows.push({
                title: "Commercial Discount / Adjustment",
                bullet: "Agreed fee concession deducted from taxable subtotal",
                qty: "—",
                rate: `-₹${(b.discountAmount || 0).toLocaleString("en-IN")}`,
                total: `-₹${(b.discountAmount || 0).toLocaleString("en-IN")}`,
              });
            }
            const taxableBase = Math.max(
              0,
              b.commissionAmount +
              legalAmt +
              (b.otherCharges || 0) -
              (b.discountAmount || 0)
            );
            if (!isVendor) {
              invoiceRows.push({
                title: `GST @ ${b.gstPercent}%`,
                bullet: `CGST ${b.gstPercent / 2}% + SGST ${b.gstPercent / 2}% on taxable value ₹${taxableBase.toLocaleString("en-IN")}`,
                qty: `${b.gstPercent}%`,
                rate: `₹${taxableBase.toLocaleString("en-IN")}`,
                total: `₹${b.gstAmount.toLocaleString("en-IN")}`,
              });
            }
            return (
              <div
                key={b.id}
                className={`rounded-2xl bg-white border border-[#E5E7EB] ${tTheme ? tTheme.borderClass : ""
                  } p-5 flex flex-col gap-4 hover:border-[#FF5800]/40 transition`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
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
                      {b.isConsolidated && (
                        <span className="rounded-full bg-purple-50 border border-purple-200 text-purple-700 px-2 py-0.5 text-[10px] font-bold">
                          Consolidated ({b.consolidatedCaseIds?.length || 1} sites)
                        </span>
                      )}
                      {matchedCase && (
                        <CaseTrackBadge
                          track={matchedCase.caseTrack}
                          daysToExpiry={matchedCase.daysToExpiry}
                        />
                      )}
                      <BillingStatusBadge status={b.status} />
                    </div>

                    <h3 className="text-lg font-extrabold text-[#18181B]">
                      {b.clientName}
                    </h3>
                    <div className="text-[11px] font-semibold text-[#52525B]">
                      Issued by:{" "}
                      <strong className="text-[#18181B]">
                        {settings?.companyName || "S&S Enterprises"}
                      </strong>{" "}
                      • GSTIN:{" "}
                      <span className="font-mono text-[#18181B]">
                        {settings?.companyGstin || "27AFBFS3797J1ZE"}
                      </span>{" "}
                      •{" "}
                      {settings?.companyAddress ||
                        "1st Floor, C-102, Shreeji Arcade, Samel Pada, Near Raj Resort, Nallasopara West, Vasai Virar, Palghar, Maharashtra, 401203"}
                    </div>
                    {role !== "VENDOR" && (
                      <div className="text-[10.5px] font-semibold text-[#3F3F46] bg-[#F8F9FA] border border-[#E5E7EB] rounded-lg px-2.5 py-1 inline-block">
                        Bank:{" "}
                        <span className="font-mono text-[#18181B]">
                          {settings?.bankDetails ||
                            "A/C Name: S AND S ENTERPRISES | Bharat Co-operative Bank (Mumbai) Ltd - Nallasopara (West) | A/C: 006212100006264 | IFSC: BCBM0000063 | MICR: 400112044 | SWIFT: BCMLINBB"}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B]">
                      {role !== "CLIENT" && <span>Vendor: {b.negotiatorName}</span>}
                      {matchedCase && (
                        <span>
                          Portal Assigned:{" "}
                          <strong className="text-[#18181B]">
                            {formatDateIN(matchedCase.portalAssignedAt)}
                          </strong>
                        </span>
                      )}
                      <span>
                        Basis:{" "}
                        {isVendor || b.rateType === "THREE_MONTH_SAVINGS_FEE"
                          ? `Monthly Rent Saved × ${b.vendorFeeMonths ?? 3} Mos`
                          : b.rateType === "SIX_MONTH_SAVINGS_FEE"
                          ? `Total Saving × 6 Mos (${b.rateValue}%)`
                          : b.rateType === "ONE_MONTH_RENEWAL_FEE"
                            ? `1-Mo Lease Renewal Fee (${b.rateValue}%)`
                            : b.rateType === "FIXED_FEE"
                              ? `Fixed ₹${b.rateValue}`
                              : `${b.rateValue}% (${b.rateType === "ANNUAL_SAVINGS_PCT"
                                ? "Annual"
                                : "Monthly"
                              } Savings)`}
                      </span>
                      {isAdminOrAccounts && (
                        <span className="rounded-lg bg-[#121214] text-[#FFAC80] px-2 py-0.5 text-[10.5px] font-bold">
                          Vendor Payout (3m): ₹{vendorPayoutAmt.toLocaleString("en-IN")} • Net: ₹
                          {(b.commissionAmount - vendorPayoutAmt).toLocaleString("en-IN")}
                        </span>
                      )}
                      <span>
                        Revised From:{" "}
                        <strong className="text-[#18181B]">
                          {b.revisedRentFrom ||
                            matchedCase?.revisedRentEffectiveDate ||
                            "Immediate"}
                        </strong>
                      </span>
                      {matchedCase && (() => {
                        const mSave =
                          matchedCase.savings?.monthlySavings ??
                          Math.max(
                            0,
                            matchedCase.currentRent -
                            (matchedCase.agreedRent ?? matchedCase.targetRent)
                          );
                        const remMos =
                          matchedCase.savings?.remainingLeaseMonths ??
                          matchedCase.leaseTermMonths ??
                          36;
                        const leaseLeftSave =
                          matchedCase.savings?.remainingLeaseSavings ??
                          mSave * remMos;
                        return (
                          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-800">
                            Rent ₹{matchedCase.currentRent.toLocaleString("en-IN")} → ₹
                            {(matchedCase.agreedRent ?? matchedCase.targetRent).toLocaleString("en-IN")}
                            {" • "}
                            Save ₹{mSave.toLocaleString("en-IN")}/mo × {remMos}m left = ₹
                            {leaseLeftSave.toLocaleString("en-IN")}
                          </span>
                        );
                      })()}
                      {!isVendor && <span>GST: {b.gstPercent}%</span>}
                      <span className="inline-flex items-center gap-1 text-gray-500">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDateIN(b.submittedAt)}
                        {b.dueDate ? ` • Due ${formatDateIN(b.dueDate)}` : ""}
                      </span>
                    </div>
                    {(b.payments && b.payments.length > 0) || (b.adjustments && b.adjustments.length > 0) ? (
                      <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-semibold text-[#52525B]">
                        <span className="rounded bg-emerald-50 text-emerald-700 px-2 py-0.5">
                          Paid ₹{(b.paidAmount || 0).toLocaleString("en-IN")}
                        </span>
                        <span className="rounded bg-amber-50 text-amber-800 px-2 py-0.5">
                          Outstanding ₹{balanceDue.toLocaleString("en-IN")}
                        </span>
                        {b.adjustments && b.adjustments.length > 0 && (
                          <span className="rounded bg-blue-50 text-blue-700 px-2 py-0.5">
                            {b.adjustments.length} Adjustment(s)
                          </span>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-t border-[#E5E7EB] lg:border-t-0 pt-3 lg:pt-0">
                    <div className="rounded-xl bg-[#FAFAFB] px-4 py-2.5 text-left sm:text-right border border-[#E5E7EB]">
                      <div className="text-[11px] text-[#52525B]">
                        {isVendor
                          ? `Monthly Saved ₹${b.monthlySavings.toLocaleString("en-IN")} × ${b.vendorFeeMonths ?? 3} Months`
                          : (
                            <>
                              Fee ₹{b.commissionAmount.toLocaleString("en-IN")} + Legal ₹
                              {(b.legalCharges ?? b.conveyanceFee).toLocaleString("en-IN")}
                              {(b.otherCharges || 0) > 0 ? ` + Other ₹${b.otherCharges?.toLocaleString("en-IN")}` : ""}
                              {(b.discountAmount || 0) > 0 ? ` - Disc ₹${b.discountAmount?.toLocaleString("en-IN")}` : ""}
                              {" "} + GST ₹{b.gstAmount.toLocaleString("en-IN")}
                            </>
                          )}
                      </div>
                      <div className="text-xl font-extrabold text-[#18181B] tabular-nums flex items-center sm:justify-end gap-0.5">
                        <IndianRupee className="w-4 h-4 text-[#F15A24]" />
                        {b.totalBillAmount.toLocaleString("en-IN")}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewBillPdf({
                            url: `/api/bills/${b.id}/pdf`,
                            title: `${b.billNumber} — ${isVendor ? "Vendor Payout Statement" : "Tax Invoice Preview"}`,
                          })
                        }
                        className="rounded-xl px-3 py-2 text-xs font-bold bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] inline-flex items-center gap-1.5 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview PDF
                      </button>
                      <a
                        href={`/api/bills/${b.id}/pdf?download=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl px-3 py-2 text-xs font-bold bg-[#F3F4F6] border border-[#E5E7EB] hover:border-[#18181B] text-[#18181B] inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#F15A24]" />
                        {isVendor ? "Payout PDF" : "Invoice PDF"}
                      </a>
                      {!readOnly && b.status !== "PAID" && b.status !== "CANCELLED" && (
                        <>
                          <button
                            onClick={() => openEditRateModal(b)}
                            className="rounded-xl bg-white border border-[#E5E7EB] hover:border-[#F15A24] text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Calculator className="w-3.5 h-3.5 text-[#F15A24]" />
                            Edit
                          </button>
                          <button
                            onClick={() => {
                              setPaymentBill(b);
                              setPayAmount(String(balanceDue || b.totalBillAmount));
                            }}
                            className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Payment
                          </button>
                          <button
                            onClick={() => setAdjustBill(b)}
                            className="rounded-xl bg-[#F4F5F7] hover:bg-[#E5E7EB] text-[#121214] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <BadgePercent className="w-3.5 h-3.5" />
                            Credit Note
                          </button>
                        </>
                      )}
                      {!readOnly && (b.status === "AUTO_SUBMITTED" || b.status === "DRAFT") && (
                        <button
                          disabled={updatingId === b.id}
                          onClick={() => handleStatusChange(b.id, "SENT")}
                          className="rounded-xl bg-[#18181B] hover:bg-black text-white px-3 py-2 text-xs font-bold"
                        >
                          Mark Sent
                        </button>
                      )}
                      {!readOnly && b.status !== "PAID" && b.status !== "CANCELLED" && (
                        <button
                          disabled={updatingId === b.id}
                          onClick={() => handleStatusChange(b.id, "PAID")}
                          className="rounded-xl bg-[#059669] hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Paid
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Clean Blue-Header Zebra-Striped Invoice Table */}
                <div className="overflow-x-auto rounded-xl border border-[#D1D5DB]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#2563EB] text-white">
                        <th className="py-2.5 px-4 font-semibold text-center sm:text-left">
                          Service Description
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                          Months/Qty
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                          Rate
                        </th>
                        <th className="py-2.5 px-4 font-semibold text-center sm:text-right whitespace-nowrap">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoiceRows.map((row, idx) => (
                        <tr
                          key={row.title}
                          className={idx % 2 === 0 ? "bg-[#DADCE0]/70" : "bg-[#F5F6F8]"}
                        >
                          <td className="py-3 px-4 align-middle">
                            <div className="font-semibold text-[#18181B]">
                              {row.title}
                            </div>
                            <ul className="list-disc pl-5 mt-1 text-[11px] text-[#3F3F46]">
                              <li>{row.bullet}</li>
                            </ul>
                          </td>
                          <td className="py-3 px-3 text-center align-middle font-medium text-[#18181B] whitespace-nowrap">
                            {row.qty}
                          </td>
                          <td className="py-3 px-3 text-center align-middle font-medium text-[#18181B] tabular-nums whitespace-nowrap">
                            {row.rate}
                          </td>
                          <td className="py-3 px-4 text-center sm:text-right align-middle font-bold text-[#18181B] tabular-nums whitespace-nowrap">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>
      </>
      )}

      {role !== "VENDOR" && billingTab === "LEGAL" && (
        <div className="space-y-5">
          {legalError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700">
              {legalError}
            </div>
          )}

          {/* Legal Invoices Summary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-drox-graphite">
                  Receipted Fees (Govt)
                </span>
                <Scale className="w-4 h-4 text-[#2563EB]" />
              </div>
              <div className="mt-2 text-xl font-extrabold text-[#18181B] tabular-nums">
                ₹{legalSummary.receiptedSum.toLocaleString("en-IN")}
              </div>
              <p className="mt-1 text-[11px] text-drox-graphite">
                Stamp Duty, Registration &amp; Red Cross
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-drox-graphite">
                  Non-Receipted Fees
                </span>
                <FileText className="w-4 h-4 text-[#FF5800]" />
              </div>
              <div className="mt-2 text-xl font-extrabold text-[#18181B] tabular-nums">
                ₹{legalSummary.nonReceiptedSum.toLocaleString("en-IN")}
              </div>
              <p className="mt-1 text-[11px] text-drox-graphite">
                Legal Fees &amp; Applicable GST
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-drox-graphite">
                  Paid Invoices
                </span>
                <CheckCircle2 className="w-4 h-4 text-[#059669]" />
              </div>
              <div className="mt-2 text-xl font-extrabold text-[#059669] tabular-nums">
                ₹{legalSummary.paidSum.toLocaleString("en-IN")}
              </div>
              <p className="mt-1 text-[11px] text-drox-graphite">
                Pending: ₹{legalSummary.pendingSum.toLocaleString("en-IN")}
              </p>
            </div>

            <div className="rounded-2xl bg-[#FF5800] text-white p-4 shadow-sm flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                  Invoice Total (Govt &amp; Legal)
                </span>
                <div className="mt-1 text-xl font-extrabold tabular-nums">
                  ₹{legalSummary.totalSum.toLocaleString("en-IN")}
                </div>
                <p className="text-[11px] text-white/85">
                  {legalInvoices.length} invoice(s) issued
                </p>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => openCreateLegalInvoice()}
                  className="mt-3 w-full rounded-xl bg-white text-[#18181B] hover:bg-gray-100 py-2 px-3 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4 text-[#FF5800]" />
                  Make Invoice
                </button>
              )}
            </div>
          </div>

          {/* Filter & Search Row */}
          <div className="rounded-2xl bg-white border border-gray-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {["ALL", "DRAFT", "GENERATED", "SENT", "PAID", "CANCELLED"].map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setLegalStatusFilter(st)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition ${
                      legalStatusFilter === st
                        ? "bg-[#18181B] text-white"
                        : "bg-gray-100 text-drox-graphite hover:bg-gray-200"
                    }`}
                  >
                    {st}
                  </button>
                ),
              )}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial sm:w-72">
              <input
                type="text"
                value={legalSearch}
                onChange={(e) => setLegalSearch(e.target.value)}
                placeholder="Search invoice no. (SS27PI001) / store / client..."
                className="w-full rounded-xl border border-gray-200 bg-drox-snow px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#FF5800]/30"
              />
            </div>
          </div>

          {/* Legal Invoices List */}
          {legalLoading ? (
            <div className="rounded-2xl bg-white border border-gray-200 p-8 text-center text-xs font-bold text-drox-graphite">
              Loading invoices...
            </div>
          ) : filteredLegalInvoices.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-gray-300 p-10 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-orange-50 text-[#FF5800] flex items-center justify-center">
                <Scale className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-extrabold text-[#18181B]">
                No Invoices Yet
              </h4>
              <p className="text-xs text-drox-graphite max-w-md mx-auto">
                Create itemized invoices (e.g. <span className="font-mono font-bold">SS27PI001</span>) separating{" "}
                <span className="underline font-bold">
                  Receipted Fees (Govt Charges)
                </span>{" "}
                (Stamp Duty, Registration fees, Red cross fees) and{" "}
                <span className="underline font-bold">Non-Receipted Fees</span>{" "}
                (Legal Fees).
              </p>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => openCreateLegalInvoice()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5800] hover:bg-orange-600 text-white px-4 py-2.5 text-xs font-extrabold transition"
                >
                  <Plus className="w-4 h-4" />
                  Make Invoice
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredLegalInvoices.map((inv) => {
                const statusBadge =
                  inv.status === "PAID"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : inv.status === "SENT"
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : inv.status === "CANCELLED"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : "bg-amber-50 text-amber-800 border-amber-200";
                const balanceDue = Math.max(
                  0,
                  inv.totalAmount -
                    (inv.status === "PAID" ? inv.totalAmount : inv.paidAmount),
                );
                return (
                  <div
                    key={inv.id}
                    className="rounded-2xl bg-white border border-gray-200 p-4 sm:p-5 shadow-sm space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-[#18181B]">
                            {inv.invoiceNumber}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${statusBadge}`}
                          >
                            {inv.status}
                          </span>
                          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-bold text-[#18181B]">
                            {inv.propertyCode}
                          </span>
                        </div>
                        <div className="text-xs text-drox-graphite font-medium">
                          Client:{" "}
                          <strong className="text-[#18181B]">
                            {inv.clientName}
                          </strong>
                          {" • "}Created:{" "}
                          {new Date(inv.createdAt).toLocaleDateString("en-GB")}
                          {inv.dueDate &&
                            ` • Due: ${new Date(inv.dueDate).toLocaleDateString("en-GB")}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-right mr-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-drox-graphite">
                            Invoice Total
                          </div>
                          <div className="text-lg font-extrabold text-[#18181B] tabular-nums">
                            ₹{inv.totalAmount.toLocaleString("en-IN")}
                          </div>
                          {balanceDue > 0 && inv.paidAmount > 0 && (
                            <div className="text-[10px] font-bold text-amber-700">
                              Balance: ₹{balanceDue.toLocaleString("en-IN")}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBillPdf({
                              url: `/api/legal-invoices/${inv.id}/pdf`,
                              title: `${inv.invoiceNumber} — ${inv.propertyCode} Invoice`,
                            })
                          }
                          className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                          Preview PDF
                        </button>

                        <a
                          href={`/api/legal-invoices/${inv.id}/pdf?download=1`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5 text-[#FF5800]" />
                          PDF
                        </a>

                        {!readOnly && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditLegalInvoice(inv)}
                              className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>

                            {(inv.status === "DRAFT" ||
                              inv.status === "GENERATED") && (
                              <button
                                type="button"
                                disabled={updatingId === inv.id}
                                onClick={() =>
                                  handleLegalStatusChange(inv, "SENT")
                                }
                                className="rounded-xl bg-[#18181B] hover:bg-black text-white px-3 py-2 text-xs font-bold"
                              >
                                Mark Sent
                              </button>
                            )}

                            {inv.status !== "PAID" &&
                              inv.status !== "CANCELLED" && (
                                <button
                                  type="button"
                                  disabled={updatingId === inv.id}
                                  onClick={() =>
                                    handleLegalStatusChange(inv, "PAID")
                                  }
                                  className="rounded-xl bg-[#059669] hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Paid
                                </button>
                              )}

                            {role === "ADMIN" && (
                              <button
                                type="button"
                                disabled={updatingId === inv.id}
                                onClick={() => handleDeleteLegalInvoice(inv)}
                                title="Delete Invoice"
                                className="rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 p-2 text-xs font-bold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Two-Section Fee Breakdown Table matching requested Legal Format */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-gray-200 bg-[#F9FAFB] p-3.5 space-y-2 text-xs">
                        <div className="font-extrabold text-[#18181B] underline">
                          Receipted Fees (Govt Charges)
                        </div>
                        <div className="flex justify-between">
                          <span className="text-drox-graphite">Stamp Duty</span>
                          <span className="font-bold text-[#18181B] tabular-nums">
                            Rs {inv.stampDutyFee.toLocaleString("en-IN")}/-
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-drox-graphite">
                            Registration fees
                          </span>
                          <span className="font-bold text-[#18181B] tabular-nums">
                            Rs {inv.registrationFee.toLocaleString("en-IN")}/-
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-drox-graphite">
                            Red cross fees
                          </span>
                          <span className="font-bold text-[#18181B] tabular-nums">
                            Rs {inv.redCrossFee.toLocaleString("en-IN")}/-
                          </span>
                        </div>
                        {inv.otherReceiptedFee > 0 && (
                          <div className="flex justify-between">
                            <span className="text-drox-graphite">
                              Other Receipted Govt Charges
                            </span>
                            <span className="font-bold text-[#18181B] tabular-nums">
                              Rs {inv.otherReceiptedFee.toLocaleString("en-IN")}
                              /-
                            </span>
                          </div>
                        )}
                        <div className="pt-2 border-t border-gray-200 flex justify-between font-extrabold text-[#18181B]">
                          <span>Subtotal (Receipted)</span>
                          <span className="tabular-nums">
                            Rs {inv.receiptedTotal.toLocaleString("en-IN")}/-
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-gray-200 bg-[#F9FAFB] p-3.5 space-y-2 text-xs flex flex-col justify-between">
                        <div className="space-y-2">
                          <div className="font-extrabold text-[#18181B] underline">
                            Non-Receipted Fees
                          </div>
                          <div className="flex justify-between">
                            <span className="text-drox-graphite">
                              Legal Fees
                            </span>
                            <span className="font-bold text-[#18181B] tabular-nums">
                              Rs {inv.legalFee.toLocaleString("en-IN")}/-
                            </span>
                          </div>
                          {inv.otherNonReceiptedFee > 0 && (
                            <div className="flex justify-between">
                              <span className="text-drox-graphite">
                                Other Non-Receipted Charges
                              </span>
                              <span className="font-bold text-[#18181B] tabular-nums">
                                Rs{" "}
                                {inv.otherNonReceiptedFee.toLocaleString(
                                  "en-IN",
                                )}
                                /-
                              </span>
                            </div>
                          )}
                          {inv.gstAmount > 0 && (
                            <div className="flex justify-between">
                              <span className="text-drox-graphite">
                                GST ({inv.gstPercent}% on Non-Receipted)
                              </span>
                              <span className="font-bold text-[#18181B] tabular-nums">
                                Rs {inv.gstAmount.toLocaleString("en-IN")}/-
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="pt-2 border-t border-gray-200 space-y-1">
                          <div className="flex justify-between font-extrabold text-[#18181B]">
                            <span>Subtotal (Non-Receipted + GST)</span>
                            <span className="tabular-nums">
                              Rs{" "}
                              {(
                                inv.nonReceiptedTotal + inv.gstAmount
                              ).toLocaleString("en-IN")}
                              /-
                            </span>
                          </div>
                          <div className="flex justify-between font-extrabold text-[#FF5800] text-sm">
                            <span>Grand Total</span>
                            <span className="tabular-nums">
                              ₹{inv.totalAmount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {inv.notes && (
                      <div className="text-[11px] text-drox-graphite bg-gray-50 rounded-xl px-3 py-2 border border-gray-200">
                        <strong className="text-[#18181B]">Remarks:</strong>{" "}
                        {inv.notes}
                      </div>
                    )}
                    <div className="text-[10.5px] font-semibold text-[#3F3F46] bg-[#F8F9FA] rounded-xl px-3 py-2 border border-[#E5E7EB]">
                      <strong className="text-[#18181B]">Bank Details:</strong>{" "}
                      <span className="font-mono">
                        {settings?.bankDetails ||
                          "A/C Name: S AND S ENTERPRISES | Bharat Co-operative Bank (Mumbai) Ltd - Nallasopara (West) | A/C: 006212100006264 | IFSC: BCBM0000063 | MICR: 400112044 | SWIFT: BCMLINBB"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MAKE / EDIT LEGAL INVOICE MODAL */}
      {legalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-2xl w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="bg-[#18181B] text-white p-5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#FF5800]">
                  S&amp;S Enterprises • Invoice
                </span>
                <h3 className="text-lg font-extrabold">
                  {editingLegal
                    ? `Edit Invoice — ${editingLegal.invoiceNumber}`
                    : "Make Invoice"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLegalModalOpen(false);
                  setEditingLegal(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLegalInvoice} className="p-5 space-y-4 text-xs">
              {legalError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 font-bold text-red-700">
                  {legalError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Invoice No.
                  </label>
                  <input
                    type="text"
                    value={legalForm.invoiceNumber}
                    onChange={(e) =>
                      setLegalForm((prev) => ({
                        ...prev,
                        invoiceNumber: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="SS27PI001"
                    className="w-full px-3 py-2.5 rounded-xl bg-drox-snow border border-gray-200 font-mono font-extrabold uppercase tracking-wide"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-drox-graphite mb-1">
                    Select Store / Site
                  </label>
                  <select
                    required
                    disabled={Boolean(editingLegal)}
                    value={legalForm.caseId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const chosen = cases.find((c) => c.id === nextId);
                      const pulledStamp = extractSiteStampDuty(chosen);
                      setLegalForm((prev) => ({
                        ...prev,
                        caseId: nextId,
                        stampDutyFee: pulledStamp || prev.stampDutyFee,
                      }));
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  >
                    <option value="">-- Select Site --</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.propertyCode} — {c.clientName} ({c.propertyAddress})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Receipted Fees Box */}
                <div className="rounded-2xl border border-gray-200 bg-drox-snow p-4 space-y-3">
                  <div className="text-sm font-extrabold text-[#18181B] underline">
                    Receipted Fees (Govt Charges)
                  </div>

                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Stamp Duty (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={legalForm.stampDutyFee}
                      onChange={(e) =>
                        setLegalForm((prev) => ({
                          ...prev,
                          stampDutyFee: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                      placeholder="16000"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Registration fees (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={legalForm.registrationFee}
                      onChange={(e) =>
                        setLegalForm((prev) => ({
                          ...prev,
                          registrationFee: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                      placeholder="10006"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Red cross fees (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={legalForm.redCrossFee}
                      onChange={(e) =>
                        setLegalForm((prev) => ({
                          ...prev,
                          redCrossFee: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                      placeholder="1500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Other Govt Receipted Charges (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={legalForm.otherReceiptedFee}
                      onChange={(e) =>
                        setLegalForm((prev) => ({
                          ...prev,
                          otherReceiptedFee: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                      placeholder="0"
                    />
                  </div>

                  <div className="pt-2 border-t border-gray-200 flex justify-between font-extrabold text-[#18181B]">
                    <span>Receipted Subtotal:</span>
                    <span className="tabular-nums">
                      ₹{legalLiveTotals.receiptedTotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                {/* Non-Receipted Fees Box */}
                <div className="rounded-2xl border border-gray-200 bg-drox-snow p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="text-sm font-extrabold text-[#18181B] underline">
                      Non-Receipted Fees
                    </div>

                    <div>
                      <label className="block font-bold text-drox-graphite mb-1">
                        Legal Fees (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={legalForm.legalFee}
                        onChange={(e) =>
                          setLegalForm((prev) => ({
                            ...prev,
                            legalFee: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                        placeholder="15000"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-drox-graphite mb-1">
                        Other Non-Receipted Charges (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={legalForm.otherNonReceiptedFee}
                        onChange={(e) =>
                          setLegalForm((prev) => ({
                            ...prev,
                            otherNonReceiptedFee: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                        placeholder="0"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-drox-graphite">
                          GST % on Non-Receipted Fees
                        </label>
                        <div className="flex gap-1">
                          {["0", "18"].map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() =>
                                setLegalForm((prev) => ({
                                  ...prev,
                                  gstPercent: g,
                                }))
                              }
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                legalForm.gstPercent === g
                                  ? "bg-[#18181B] text-white"
                                  : "bg-white border border-gray-200 text-drox-graphite"
                              }`}
                            >
                              {g}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={legalForm.gstPercent}
                        onChange={(e) =>
                          setLegalForm((prev) => ({
                            ...prev,
                            gstPercent: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-gray-200 space-y-1">
                    <div className="flex justify-between font-bold text-[#18181B]">
                      <span>Non-Receipted Subtotal:</span>
                      <span className="tabular-nums">
                        ₹
                        {legalLiveTotals.nonReceiptedTotal.toLocaleString(
                          "en-IN",
                        )}
                      </span>
                    </div>
                    {legalLiveTotals.gstAmount > 0 && (
                      <div className="flex justify-between font-bold text-drox-graphite">
                        <span>GST ({legalForm.gstPercent}%):</span>
                        <span className="tabular-nums">
                          ₹{legalLiveTotals.gstAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={legalForm.dueDate}
                    onChange={(e) =>
                      setLegalForm((prev) => ({
                        ...prev,
                        dueDate: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Invoice Status
                  </label>
                  <select
                    value={legalForm.status}
                    onChange={(e) =>
                      setLegalForm((prev) => ({
                        ...prev,
                        status: e.target.value as LegalInvoiceItem["status"],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="GENERATED">GENERATED</option>
                    <option value="SENT">SENT</option>
                    <option value="PAID">PAID</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-drox-graphite mb-1">
                  Remarks / Reference Notes
                </label>
                <textarea
                  rows={2}
                  value={legalForm.notes}
                  onChange={(e) =>
                    setLegalForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Optional challan ref, e-stamp number, or legal fee note..."
                  className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-medium"
                />
              </div>

              <div className="rounded-2xl bg-[#18181B] text-white p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                    Receipted (₹{legalLiveTotals.receiptedTotal.toLocaleString("en-IN")}) + Non-Receipted &amp; GST (₹
                    {(
                      legalLiveTotals.nonReceiptedTotal +
                      legalLiveTotals.gstAmount
                    ).toLocaleString("en-IN")}
                    )
                  </div>
                  <div className="text-xl font-extrabold text-[#FF5800] tabular-nums">
                    Grand Total: ₹
                    {legalLiveTotals.totalAmount.toLocaleString("en-IN")}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLegalModalOpen(false);
                      setEditingLegal(null);
                    }}
                    className="rounded-xl border border-white/20 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={legalSaving || !legalForm.caseId}
                    className="rounded-xl bg-[#FF5800] hover:bg-orange-600 disabled:opacity-50 px-5 py-2.5 text-xs font-extrabold text-white transition"
                  >
                    {legalSaving
                      ? "Saving..."
                      : editingLegal
                        ? "Update Invoice"
                        : "Create Invoice"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RATE-BASED & CONSOLIDATED INVOICE MODAL */}
      {(creatingForCase || editingBill || consolidateOpen) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-lg w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="bg-[#F15A24] text-white p-5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/85">
                  Accounts Rate Calculator
                </span>
                <h3 className="text-lg font-extrabold">
                  {consolidateOpen
                    ? `Consolidated Invoice (${consolidateIds.length} Sites)`
                    : creatingForCase
                      ? `Make Invoice — ${creatingForCase.propertyCode}`
                      : `Edit Invoice — ${editingBill?.billNumber}`}
                </h3>
              </div>
              <button
                onClick={() => {
                  setCreatingForCase(null);
                  setEditingBill(null);
                  setConsolidateOpen(false);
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
                    <option value="ONE_MONTH_RENEWAL_FEE">
                      1-Month Rent Lease Renewal Charge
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    {rateType === "FIXED_FEE"
                      ? "Flat Fee (₹)"
                      : "Weight (%)"}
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
                    Other Charges (₹)
                  </label>
                  <input
                    type="number"
                    value={otherCharges}
                    onChange={(e) => setOtherCharges(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Discount (₹)
                  </label>
                  <input
                    type="number"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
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
                <div>
                  <label className="block font-bold text-drox-graphite mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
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
                  <span>Service Charges:</span>
                  <span>₹{liveCalc.base.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-gray-300">
                  <span>Legal &amp; Document Charges:</span>
                  <span>₹{liveCalc.legal.toLocaleString("en-IN")}</span>
                </div>
                {liveCalc.oth > 0 && (
                  <div className="flex justify-between text-gray-300">
                    <span>Other Approved Charges:</span>
                    <span>₹{liveCalc.oth.toLocaleString("en-IN")}</span>
                  </div>
                )}
                {liveCalc.disc > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Credit / Discount:</span>
                    <span>-₹{liveCalc.disc.toLocaleString("en-IN")}</span>
                  </div>
                )}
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
                    setConsolidateOpen(false);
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

      {/* PAYMENT RECORDING MODAL */}
      {paymentBill && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-md w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden">
            <div className="bg-[#121214] text-white p-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                  Record Payment Receipt
                </div>
                <h3 className="text-sm font-extrabold">{paymentBill.billNumber}</h3>
              </div>
              <button onClick={() => setPaymentBill(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Amount Received (₹) *</label>
                <input
                  type="number"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                  >
                    <option value="NEFT/RTGS">NEFT / RTGS</option>
                    <option value="UPI">UPI</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="TDS_ADJUSTMENT">TDS / Adjustment</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">UTR / Ref No</label>
                  <input
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="UTR..."
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Notes</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPaymentBill(null)} className="px-4 py-2 font-bold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRate}
                  className="rounded-xl bg-[#059669] text-white px-4 py-2 font-bold"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREDIT NOTE / ADJUSTMENT MODAL */}
      {adjustBill && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-md w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden">
            <div className="bg-[#121214] text-white p-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                  Credit Note / Invoice Adjustment
                </div>
                <h3 className="text-sm font-extrabold">{adjustBill.billNumber}</h3>
              </div>
              <button onClick={() => setAdjustBill(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordAdjustment} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Adjustment Type</label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as "CREDIT_NOTE" | "DISCOUNT" | "SURCHARGE")}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
                  >
                    <option value="CREDIT_NOTE">Credit Note (-)</option>
                    <option value="DISCOUNT">Discount (-)</option>
                    <option value="SURCHARGE">Additional Surcharge (+)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Mandatory Reason *</label>
                <input
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Reason for credit note or adjustment..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdjustBill(null)} className="px-4 py-2 font-bold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRate}
                  className="rounded-xl bg-[#FF5800] text-white px-4 py-2 font-bold"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PdfPreviewModal
        url={previewBillPdf?.url ?? null}
        title={previewBillPdf?.title}
        onClose={() => setPreviewBillPdf(null)}
      />
    </div>
  );
}
