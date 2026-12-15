"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  MapPin,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Tag,
  Upload,
  ReceiptIndianRupee,
  AlertCircle,
  Bell,
  Eye,
  Printer,
  RefreshCw,
} from "lucide-react";
import {
  AppSettingsData,
  AutoBill,
  InAppNotificationItem,
  NegotiationCase,
  PublicUser,
} from "@/types/portal";
import { formatDateIN, REPORT_PRESETS } from "@/lib/constants";
import { exportPortfolioExcel, ReportPreset } from "@/lib/exportExcel";
import {
  downloadSampleSitesExcel,
  ParsedExcelSiteRow,
  parseSiteExcelBuffer,
} from "@/lib/siteExcel";
import {
  AgreementStatusBadge,
  CaseTrackBadge,
  getCaseTrackTheme,
  StatusBadge,
} from "./StatusBadge";
import {
  ClientStatusTimelineChart,
  MiniRingKpiCard,
  SavingsTrendAreaChart,
  StageDonutChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import { AgreementDraftModal } from "./AgreementDraftModal";
import { SiteDetailView } from "./SiteDetailView";
import { AccountsBillsView } from "./AccountsBillsView";

export type ClientTab =
  | "overview"
  | "sites"
  | "lease-renewal"
  | "timeline"
  | "agreements"
  | "approvals"
  | "savings"
  | "billing"
  | "reports"
  | "notifications"
  | "excel"
  | "submit";

interface ClientPortalViewProps {
  user: PublicUser;
  tab: ClientTab;
  onChangeTab: (tab: ClientTab) => void;
  cases: NegotiationCase[];
  bills?: AutoBill[];
  notifications?: InAppNotificationItem[];
  settings?: AppSettingsData;
  onMarkNotificationsRead?: (ids?: string[]) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const PREMISES_TYPES = [
  "Commercial Retail",
  "Clinic / Healthcare",
  "Office Space",
  "Warehouse / Godown",
  "Bank / Financial",
  "Restaurant / Hospitality",
  "Industrial Unit",
];

const INDIAN_STATES = [
  "Maharashtra",
  "Karnataka",
  "Delhi (NCT)",
  "Gujarat",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "West Bengal",
  "Rajasthan",
  "Haryana",
  "Kerala",
  "Madhya Pradesh",
  "Punjab",
  "Bihar",
  "Odisha",
  "Andhra Pradesh",
  "Other State / UT",
];

export function ClientPortalView({
  user,
  tab,
  onChangeTab,
  cases,
  bills = [],
  notifications = [],
  settings,
  onMarkNotificationsRead,
  onRefresh,
}: ClientPortalViewProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [excelFileName, setExcelFileName] = useState("");
  const [excelPreview, setExcelPreview] = useState<ParsedExcelSiteRow[]>([]);
  const [excelSubmitting, setExcelSubmitting] = useState(false);

  const [siteSearch, setSiteSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [trackFilter, setTrackFilter] = useState<string>("ALL");
  const [cityFilter, setCityFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [dateFromFilter, setDateFromFilter] = useState<string>("");
  const [dateToFilter, setDateToFilter] = useState<string>("");
  const [sortBy, setSortBy] = useState<"NEWEST" | "SAVINGS_DESC" | "RENT_DESC">("NEWEST");
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const [selectedDetailCase, setSelectedDetailCase] = useState<NegotiationCase | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [agreementCase, setAgreementCase] = useState<NegotiationCase | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Single Site Government & Lease Submission Form
  const [propertyCode, setPropertyCode] = useState("");
  const [clientName, setClientName] = useState("");
  const [premisesType, setPremisesType] = useState("Commercial Retail");
  const [carpetAreaSqFt, setCarpetAreaSqFt] = useState("");
  const [area, setArea] = useState("");
  const [propertyAddress, setPropertyAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("Maharashtra");
  const [pincode, setPincode] = useState("");
  const [wardZone, setWardZone] = useState("");
  const [landlordName, setLandlordName] = useState("");
  const [landlordPhone, setLandlordPhone] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [agreementRegNo, setAgreementRegNo] = useState("");
  const [landlordPan, setLandlordPan] = useState("");
  const [landlordGstin, setLandlordGstin] = useState("");
  const [liveDate, setLiveDate] = useState("");
  const [leaseTermMonths, setLeaseTermMonths] = useState("36");
  const [currentRent, setCurrentRent] = useState("");
  const [securityDeposit, setSecurityDeposit] = useState("");
  const [targetRent, setTargetRent] = useState("");
  const [description, setDescription] = useState("");

  const metrics = useMemo(() => {
    const total = cases.length;
    const underDiscussionCases = cases.filter(
      (c) => c.stage !== "APPROVED" && c.stage !== "REJECTED"
    );
    const approvedCases = cases.filter((c) => c.stage === "APPROVED");
    const rejectedCases = cases.filter((c) => c.stage === "REJECTED");

    // Card 1: Projected Saving for under-discussion stores (monthly + 36-mo)
    const projectedMonthlySaving = underDiscussionCases.reduce((s, c) => {
      const targetOrDiscuss =
        c.agreedRent && c.agreedRent < c.currentRent ? c.agreedRent : c.targetRent;
      return s + Math.max(0, c.currentRent - targetOrDiscuss);
    }, 0);

    // Card 2: Actual negotiated saving (Approved stores)
    const actualMonthlySaving = approvedCases.reduce(
      (s, c) =>
        s +
        Math.max(
          0,
          c.currentRent - (c.agreedRent ?? c.currentRent)
        ),
      0
    );

    const avgApprovedPct =
      approvedCases.length > 0
        ? Number(
            (
              approvedCases.reduce(
                (s, c) => s + (c.approvedPercent ?? 0),
                0
              ) / approvedCases.length
            ).toFixed(1)
          )
        : 0;

    // Card 3: Update Label (strictly 3 client stages)
    const latestAudit = cases
      .flatMap((c) =>
        (c.auditTrail || []).map((a) => ({
          propertyCode: c.propertyCode,
          clientName: c.clientName,
          stage: c.stage,
          action: a.action,
          detail: a.detail,
          timestamp: a.timestamp,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      )[0];

    const approvedNetRent = approvedCases.reduce(
      (s, c) => s + (c.agreedRent ?? c.currentRent),
      0
    );

    const rentComparisonItems = [...cases]
      .sort(
        (a, b) =>
          (a.stage === "APPROVED" ? -1 : 1) - (b.stage === "APPROVED" ? -1 : 1)
      )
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

    const savingsTrendPoints = cases.slice(0, 12).map((c) => {
      const eff =
        c.stage === "APPROVED" && c.agreedRent
          ? c.agreedRent
          : c.agreedRent && c.agreedRent < c.currentRent
          ? c.agreedRent
          : c.targetRent;
      const saved = Math.max(0, c.currentRent - eff);
      const tag = c.stage === "APPROVED" ? "Actual" : "Projected";
      return {
        label: c.propertyCode.slice(-6),
        value: saved,
        formatted: `₹${saved.toLocaleString("en-IN")}/mo (${tag})`,
      };
    });

    const agreementSentCount = cases.filter(
      (c) => c.agreementStatus === "APPROVED_SENT" || c.agreementStatus === "EXECUTED"
    ).length;
    const awaitingClientApprovalCount = cases.filter(
      (c) =>
        c.agreementStatus === "SENT_TO_CLIENT" ||
        c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
        c.agreementStatus === "REVISION_REQUESTED"
    ).length;
    const clientApprovedCount = cases.filter(
      (c) => c.agreementStatus === "CLIENT_APPROVED" || c.agreementStatus === "FINAL_DOCUMENT_CREATED" || c.agreementStatus === "PENDING_EXECUTION"
    ).length;
    const upcomingRenewalsCount = cases.filter(
      (c) =>
        c.caseTrack === "LEASE_RENEWAL" ||
        (typeof c.daysToExpiry === "number" && c.daysToExpiry <= 180)
    ).length;
    const totalRealizedSavings = cases.reduce(
      (s, c) => s + (c.savings?.realizedSavingsToDate ?? 0),
      0
    );
    const totalBillingAmount = bills
      .filter((b) => b.status !== "CANCELLED")
      .reduce((s, b) => s + b.totalBillAmount, 0);
    const leaseRenewalCases = cases.filter((c) => c.caseTrack === "LEASE_RENEWAL");
    const uniqueCities = Array.from(new Set(cases.map((c) => c.city).filter(Boolean))).sort();
    const uniqueTypes = Array.from(new Set(cases.map((c) => c.premisesType).filter(Boolean))).sort();

    return {
      total,
      inDiscussion: underDiscussionCases.length,
      approved: approvedCases.length,
      rejected: rejectedCases.length,
      underProgressCount: underDiscussionCases.length,
      projectedMonthlySaving,
      projectedAnnualSaving: projectedMonthlySaving * 12,
      projectedThirtySixSaving: projectedMonthlySaving * 36,
      actualMonthlySaving,
      actualAnnualSaving: actualMonthlySaving * 12,
      actualThirtySixSaving: actualMonthlySaving * 36,
      totalRealizedSavings,
      billingSixMonthBasis: actualMonthlySaving * 6,
      totalBillingAmount,
      avgApprovedPct,
      approvedNetRent,
      latestAudit,
      agreementSentCount,
      awaitingClientApprovalCount,
      clientApprovedCount,
      upcomingRenewalsCount,
      leaseRenewalCount: leaseRenewalCases.length,
      uniqueCities,
      uniqueTypes,
      rentComparisonItems,
      savingsTrendPoints,
    };
  }, [cases, bills]);

  const filteredCases = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    const list = cases.filter((c) => {
      const matchesStage =
        stageFilter === "ALL" ||
        (stageFilter === "UNDER_DISCUSSION"
          ? c.stage !== "APPROVED" && c.stage !== "REJECTED"
          : c.stage === stageFilter);
      const matchesTrack = trackFilter === "ALL" || c.caseTrack === trackFilter;
      const matchesCity = cityFilter === "ALL" || c.city === cityFilter;
      const matchesType = typeFilter === "ALL" || c.premisesType === typeFilter;
      const assignedMs = new Date(c.portalAssignedAt || c.createdAt).getTime();
      const matchesFrom =
        !dateFromFilter || assignedMs >= new Date(dateFromFilter).getTime();
      const matchesTo =
        !dateToFilter || assignedMs <= new Date(dateToFilter).getTime() + 86400000;
      const matchesSearch =
        !q ||
        c.propertyCode.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.landlordName.toLowerCase().includes(q);
      return (
        matchesStage &&
        matchesTrack &&
        matchesCity &&
        matchesType &&
        matchesFrom &&
        matchesTo &&
        matchesSearch
      );
    });
    if (sortBy === "SAVINGS_DESC") {
      return [...list].sort(
        (a, b) => (b.savings?.monthlySavings ?? 0) - (a.savings?.monthlySavings ?? 0)
      );
    }
    if (sortBy === "RENT_DESC") {
      return [...list].sort((a, b) => b.currentRent - a.currentRent);
    }
    return list;
  }, [
    cases,
    stageFilter,
    trackFilter,
    cityFilter,
    typeFilter,
    dateFromFilter,
    dateToFilter,
    siteSearch,
    sortBy,
  ]);

  const paginatedCases = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredCases.slice(start, start + pageSize);
  }, [filteredCases, page]);
  const totalPages = Math.max(1, Math.ceil(filteredCases.length / pageSize));

  const fmtDate = (iso?: string) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const numericCurrent = Number(currentRent) || 0;
  const numericTarget = Number(targetRent) || 0;
  const previewReductionPct =
    numericCurrent > 0 && numericTarget > 0
      ? Number(
          (((numericCurrent - numericTarget) / numericCurrent) * 100).toFixed(1)
        )
      : 0;

  const applyTargetPreset = (pct: number) => {
    if (numericCurrent <= 0) return;
    setTargetRent(String(Math.round(numericCurrent * (1 - pct / 100))));
  };

  const resetForm = () => {
    setPropertyCode("");
    setClientName("");
    setPremisesType("Commercial Retail");
    setCarpetAreaSqFt("");
    setArea("");
    setPropertyAddress("");
    setCity("");
    setStateName("Maharashtra");
    setPincode("");
    setWardZone("");
    setLandlordName("");
    setLandlordPhone("");
    setStorePhone("");
    setAgreementRegNo("");
    setLandlordPan("");
    setLandlordGstin("");
    setLiveDate("");
    setLeaseTermMonths("36");
    setCurrentRent("");
    setSecurityDeposit("");
    setTargetRent("");
    setDescription("");
  };

  const handleSubmitSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!clientName.trim() || !propertyAddress.trim() || numericCurrent <= 0) {
      setFormError(
        "Please enter Store/Premises Name, Registered Address, and Existing Monthly Rent."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: [
            {
              propertyCode: propertyCode.trim() || undefined,
              clientName: clientName.trim(),
              premisesType,
              carpetAreaSqFt: carpetAreaSqFt ? Number(carpetAreaSqFt) : undefined,
              area: area.trim() || city.trim() || "Main Locality",
              propertyAddress: propertyAddress.trim(),
              city: city.trim(),
              state: stateName,
              pincode: pincode.trim(),
              wardZone: wardZone.trim(),
              landlordName: landlordName.trim(),
              landlordPhone: landlordPhone.trim(),
              storePhone: storePhone.trim(),
              agreementRegNo: agreementRegNo.trim(),
              landlordPan: landlordPan.trim(),
              landlordGstin: landlordGstin.trim(),
              liveDate: liveDate.trim(),
              leaseTermMonths: Number(leaseTermMonths) || 36,
              currentRent: Math.round(numericCurrent),
              securityDeposit: securityDeposit
                ? Math.round(Number(securityDeposit))
                : undefined,
              targetRent:
                numericTarget > 0
                  ? Math.round(numericTarget)
                  : Math.round(numericCurrent * 0.85),
              description: description.trim() || undefined,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not submit rent reduction request.");
        return;
      }

      resetForm();
      await onRefresh();
      onChangeTab("sites");
      setToast("Site submitted successfully.");
      setTimeout(() => setToast(null), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  const renderSiteCard = (c: NegotiationCase) => {
    const isApproved = c.stage === "APPROVED";
    const isRejected = c.stage === "REJECTED";
    const progressPct = isApproved || isRejected ? 100 : 60;
    const isExpanded = expandedId === c.id;
    const trackTheme = getCaseTrackTheme(c.caseTrack);
    const revisedRent = isApproved
      ? c.agreedRent ?? c.currentRent
      : c.agreedRent && c.agreedRent < c.currentRent
      ? c.agreedRent
      : c.targetRent;
    const savingAmount = Math.max(0, c.currentRent - revisedRent);
    const sixMonthBillingSaving = savingAmount * 6;
    const thirtySixMonthSaving = savingAmount * 36;
    const clientStageLabel = isApproved
      ? "Approved"
      : isRejected
      ? "Rejected"
      : "Under Discussion";
    const revisedFromLabel =
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Immediate";

    return (
      <div
        key={c.id}
        className={`rounded-2xl bg-white border border-[#E5E7EB] ${trackTheme.borderClass} p-5 space-y-4 portal-card-hover`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-mono text-xs font-bold px-2 py-0.5 rounded-md"
                style={{
                  backgroundColor: trackTheme.softHex,
                  color: trackTheme.hex,
                }}
              >
                {c.propertyCode}
              </span>
              <StatusBadge stage={c.stage} clientMode />
              <CaseTrackBadge
                track={c.caseTrack}
                daysToExpiry={c.daysToExpiry}
              />
              <AgreementStatusBadge status={c.agreementStatus} />
            </div>
            <div className="text-[10.5px] font-semibold text-[#424242] mt-1.5">
              Workflow:{" "}
              <span style={{ color: trackTheme.hex }}>
                {c.caseTrack === "LEASE_RENEWAL"
                  ? "Entire Lease Renewal Draft -> Client Approval -> Executed"
                  : "Rent Addendum Draft -> Client Approval -> Executed"}
              </span>
            </div>
            <h3 className="text-base font-bold text-[#121214] mt-1.5">
              {c.clientName}
            </h3>
            <p className="text-xs text-[#424242] mt-0.5 flex items-start gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#FF5800] shrink-0 mt-0.5" />
              <span>
                {c.propertyAddress}
                {c.city ? `, ${c.city}` : ""}
                {c.state ? `, ${c.state}` : ""}
                {c.pincode ? ` - ${c.pincode}` : ""}
              </span>
            </p>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[11px] font-medium text-[#424242]">
              Existing Rent
            </div>
            <div className="text-base font-extrabold text-[#121214] tabular-nums">
              ₹{c.currentRent.toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] font-bold text-[#FF5800] tabular-nums">
              {isApproved
                ? `Revised: ₹${revisedRent.toLocaleString("en-IN")}`
                : `Target: ₹${revisedRent.toLocaleString("en-IN")}`}
            </div>
            <div className="text-[10px] font-bold text-emerald-700 tabular-nums mt-0.5">
              {isApproved ? "Saved" : "Projected"}: ₹
              {savingAmount.toLocaleString("en-IN")}/mo
            </div>
            <div className="text-[10px] font-bold text-[#121214] tabular-nums">
              36-Mo (36×1m): ₹{thirtySixMonthSaving.toLocaleString("en-IN")}
            </div>
          </div>
        </div>

        {/* Assignment Dates & Lease Window Grid (Always Visible) */}
        <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
          <div>
            <span className="text-gray-500 block">Assigned to Rental Portal</span>
            <span className="font-bold text-[#121214]">
              {formatDateIN(c.portalAssignedAt || c.createdAt)}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Desk Assigned Date</span>
            <span className="font-bold text-[#121214]">
              {formatDateIN(c.originalVendorAssignedAt || c.vendorAssignedAt)}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Lease Start → End</span>
            <span className="font-semibold text-[#121214]">
              {c.liveDate || "—"}
              {c.leaseEndDate ? ` → ${c.leaseEndDate}` : ""}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Landlord</span>
            <span className="font-semibold text-[#121214]">
              {c.landlordName || "—"}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">36-Month Total Saving</span>
            <span className="font-extrabold text-[#FF5800] tabular-nums">
              ₹{thirtySixMonthSaving.toLocaleString("en-IN")}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Agreement Reg No</span>
            <span className="font-mono font-semibold text-[#121214]">
              {c.agreementRegNo || "—"}
            </span>
          </div>
        </div>

        {/* APPROVED DETAIL BLOCK (Date, Revised Rent Effective From, Saving, Billing x6 + Legal 1800) */}
        {isApproved && (
          <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-emerald-800 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Approved on {fmtDate(c.approvedAt)} • Revised Rent From:{" "}
                <span className="underline">{revisedFromLabel}</span>
              </span>
              <span className="rounded-full bg-emerald-700 text-white px-2.5 py-0.5 text-[10px] font-bold">
                {c.approvedPercent ?? 0}% Negotiated
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-emerald-200/70 text-[11px]">
              <div>
                <span className="text-emerald-800/80 block">Revised Full-Month Rent</span>
                <strong className="text-[#121214]">
                  ₹{revisedRent.toLocaleString("en-IN")}/mo
                </strong>{" "}
                <span className="text-emerald-700">
                  (Save ₹{savingAmount.toLocaleString("en-IN")}/mo)
                </span>
              </div>
              <div>
                <span className="text-emerald-800/80 block">
                  Billing (Saving × 6 Mos + Legal)
                </span>
                <strong className="text-[#121214]">
                  ₹{sixMonthBillingSaving.toLocaleString("en-IN")} + ₹1,800
                </strong>
              </div>
              <div className="flex items-center sm:justify-end">
                {c.billId && (
                  <a
                    href={`/api/bills/${c.billId}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <ReceiptIndianRupee className="w-3.5 h-3.5" />
                    Tax Invoice PDF
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* REJECTED DETAIL BLOCK (Portal Received Date, Rejected Date, Landlord Feedback) */}
        {isRejected && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 space-y-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold text-red-800">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" />
                Not Done — Landlord Feedback
              </span>
              <span className="text-[10.5px] font-mono text-red-700">
                Received: {fmtDate(c.createdAt)} • Closed: {fmtDate(c.rejectedAt)}
              </span>
            </div>
            <p className="text-[#121214] font-semibold">
              {c.declineReason || c.description || "Landlord not ready for rent reduction / renewal."}
            </p>
          </div>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#424242]">
              Status: {clientStageLabel}
            </span>
            <span className="font-bold text-[#121214]">
              {isApproved && c.approvedPercent
                ? `${c.approvedPercent}% saved`
                : `${c.negotiationProgress ?? progressPct}%`}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#F4F5F7] overflow-hidden">
            <div
              style={{ width: `${c.negotiationProgress ?? progressPct}%` }}
              className={`h-full rounded-full transition-all duration-300 ${
                isApproved
                  ? "bg-emerald-600"
                  : isRejected
                  ? "bg-red-500"
                  : "bg-amber-500"
              }`}
            />
          </div>
        </div>

        {/* DRAFT SENT TO CLIENT APPROVAL OR EXECUTED AGREEMENT BANNER */}
        {(c.agreementStatus === "SENT_TO_CLIENT" ||
          c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
          c.agreementStatus === "REVISION_REQUESTED") && (
          <div className="rounded-xl bg-[#EFF6FF] border-2 border-[#2563EB] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                Action Required: Approve{" "}
                {c.caseTrack === "LEASE_RENEWAL"
                  ? "Lease Renewal Agreement Draft"
                  : "Rent Reduction Addendum Draft"}
              </div>
              <div className="text-xs font-bold text-[#121214] truncate">
                {c.agreementTitle || c.clientName} • Effective{" "}
                {revisedFromLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAgreementCase(c)}
              className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Review &amp; Approve Draft
            </button>
          </div>
        )}

        {(c.agreementStatus === "APPROVED_SENT" || c.agreementStatus === "EXECUTED") && (
          <div className="rounded-xl bg-[#121214] text-white p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>
                  Executed &amp; Approved{" "}
                  {c.agreementType === "LEASE_RENEWAL_AGREEMENT"
                    ? "Lease Renewal Agreement"
                    : "Rent Reduction Addendum"}
                </span>
              </div>
              <div className="text-xs font-semibold text-white/85 truncate">
                {c.agreementTitle} • Effective{" "}
                {c.agreementEffectiveDate || "Immediate"}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAgreementCase(c)}
                className="rounded-lg bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-[11px] font-bold"
              >
                View Agreement
              </button>
              <a
                href={`/api/cases/${c.id}/agreement/pdf`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                title="Blank top margin reserved for printing on your Company Letterhead"
              >
                <FileText className="w-3 h-3" />
                Official PDF (Letterhead Top)
              </a>
            </div>
          </div>
        )}

        {c.description && (
          <div className="text-xs text-[#424242] bg-[#F4F5F7] rounded-xl px-3 py-2">
            <strong className="text-[#121214]">Latest Note:</strong>{" "}
            {c.description}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E5E7EB]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedDetailCase(c)}
              className="text-xs font-bold text-[#FF5800] hover:underline inline-flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              Full Site Details
            </button>
            <button
              onClick={() => setExpandedId(isExpanded ? null : c.id)}
              className="text-xs font-semibold text-[#424242] hover:text-[#121214]"
            >
              {isExpanded
                ? "Hide Updates"
                : `Quick Timeline (${c.auditTrail.length})`}
            </button>
          </div>
          <a
            href={`/api/contracts/${c.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-bold text-[#121214] hover:text-[#FF5800] inline-flex items-center gap-1"
          >
            <FileText className="w-3.5 h-3.5" />
            Summary PDF
          </a>
        </div>

        {isExpanded && (
          <div className="rounded-xl border border-[#E5E7EB] divide-y divide-[#E5E7EB] bg-[#F8F9FA] text-xs">
            {c.auditTrail.map((a) => (
              <div
                key={a.id}
                className="p-2.5 flex items-start justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-[#FF5800]">
                    {a.action.replace(/_/g, " ")}
                  </span>{" "}
                  <span className="text-[#424242]">
                    ({a.actor}) — {a.detail}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-gray-500 shrink-0 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(a.timestamp).toLocaleDateString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const activeDetailCase = selectedDetailCase
    ? cases.find((c) => c.id === selectedDetailCase.id) || selectedDetailCase
    : null;

  if (activeDetailCase) {
    return (
      <div className="space-y-4">
        <SiteDetailView
          siteCase={activeDetailCase}
          role="CLIENT"
          onBack={() => setSelectedDetailCase(null)}
          onRefresh={onRefresh}
          onOpenAgreementModal={(c) => setAgreementCase(c)}
        />
        {agreementCase && (
          <AgreementDraftModal
            siteCase={agreementCase}
            role="CLIENT"
            onClose={() => setAgreementCase(null)}
            onSaved={async () => {
              await onRefresh();
            }}
          />
        )}
      </div>
    );
  }

  const pendingApprovalsList = cases.filter(
    (c) =>
      c.agreementStatus === "SENT_TO_CLIENT" ||
      c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
      c.agreementStatus === "REVISION_REQUESTED"
  );
  const unreadNotificationCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5 animate-fade-up">
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 rounded-xl bg-[#121214] text-white px-4 py-3 shadow-lg flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[#FF5800] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Client Multi-Page Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-2xl p-1.5">
          {(
            [
              ["overview", "Dashboard"],
              ["sites", `My Sites (${cases.length})`],
              ["lease-renewal", `Lease Renewal (${metrics.leaseRenewalCount})`],
              ["agreements", `Agreements (${metrics.agreementSentCount})`],
              ["approvals", `Approvals (${pendingApprovalsList.length})`],
              ["savings", "Savings"],
              ["billing", `Billing (${bills.length})`],
              ["reports", "Reports"],
              ["notifications", `Alerts (${unreadNotificationCount})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition ${
                tab === id
                  ? "bg-[#FF5800] text-white"
                  : "text-[#424242] hover:text-[#121214] hover:bg-[#F4F5F7]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={async () => {
              await exportPortfolioExcel({
                cases,
                bills,
                role: "CLIENT",
                ownerName: user.name,
              });
              setToast("Exported 9-sheet formatted Client Workbook (.xlsx).");
              setTimeout(() => setToast(null), 3500);
            }}
            className="rounded-xl bg-[#121214] hover:bg-[#FF5800] text-white px-3 py-2 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setPdfPreviewUrl("/api/cases/summary-pdf")}
            className="rounded-xl bg-white hover:border-[#FF5800] border border-[#E5E7EB] text-[#121214] px-3 py-2 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
          >
            <FileText className="w-3.5 h-3.5 text-[#FF5800]" />
            Executive PDF
          </button>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#424242] bg-white border border-[#E5E7EB] rounded-xl px-3 py-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FF5800]" />
            <span>{user.email}</span>
          </div>
        </div>
      </div>

      {/* ==================== PAGE 1: ENTERPRISE CLIENT DASHBOARD (12 CLICKABLE CARDS + 6 CHARTS + FILTERS) ==================== */}
      {tab === "overview" && (
        <div className="space-y-5">
          {/* Quick Filter Strip on Dashboard */}
          <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#121214]">Dashboard Filters:</span>
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2.5 py-1.5 font-semibold"
              >
                <option value="ALL">All Cities ({metrics.uniqueCities.length})</option>
                {metrics.uniqueCities.map((ct) => (
                  <option key={ct} value={ct}>{ct}</option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2.5 py-1.5 font-semibold"
              >
                <option value="ALL">All Site Types</option>
                {metrics.uniqueTypes.map((tp) => (
                  <option key={tp} value={tp}>{tp}</option>
                ))}
              </select>
              <input
                type="date"
                value={dateFromFilter}
                onChange={(e) => setDateFromFilter(e.target.value)}
                title="Assigned From"
                className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2 py-1 font-mono text-[11px]"
              />
              <input
                type="date"
                value={dateToFilter}
                onChange={(e) => setDateToFilter(e.target.value)}
                title="Assigned To"
                className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2 py-1 font-mono text-[11px]"
              />
            </div>
            {(cityFilter !== "ALL" || typeFilter !== "ALL" || dateFromFilter || dateToFilter) && (
              <button
                type="button"
                onClick={() => {
                  setCityFilter("ALL");
                  setTypeFilter("ALL");
                  setDateFromFilter("");
                  setDateToFilter("");
                }}
                className="text-[11px] font-bold text-[#FF5800] hover:underline"
              >
                Reset Filters
              </button>
            )}
          </div>

          {/* 12 CLICKABLE SUMMARY CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {[
              {
                label: "Total Sites",
                value: String(metrics.total),
                sub: "Assigned to Portal",
                tone: "bg-white border-[#E5E7EB] text-[#121214]",
                onClick: () => {
                  setStageFilter("ALL");
                  setTrackFilter("ALL");
                  onChangeTab("sites");
                },
              },
              {
                label: "Under Discussion",
                value: String(metrics.inDiscussion),
                sub: "Live Negotiation / Renewal",
                tone: "bg-amber-50 border-amber-200 text-amber-900",
                onClick: () => {
                  setStageFilter("UNDER_DISCUSSION");
                  onChangeTab("sites");
                },
              },
              {
                label: "Approved Sites",
                value: String(metrics.approved),
                sub: `Avg ${metrics.avgApprovedPct}% Cut`,
                tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
                onClick: () => {
                  setStageFilter("APPROVED");
                  onChangeTab("sites");
                },
              },
              {
                label: "Rejected Sites",
                value: String(metrics.rejected),
                sub: "Landlord Feedback Recorded",
                tone: "bg-red-50 border-red-200 text-red-900",
                onClick: () => {
                  setStageFilter("REJECTED");
                  onChangeTab("sites");
                },
              },
              {
                label: "Monthly Rent Savings",
                value: `₹${metrics.actualMonthlySaving.toLocaleString("en-IN")}`,
                sub: "Approved / mo",
                tone: "bg-white border-[#E5E7EB] text-[#121214]",
                onClick: () => onChangeTab("savings"),
              },
              {
                label: "Annual Rent Savings",
                value: `₹${metrics.actualAnnualSaving.toLocaleString("en-IN")}`,
                sub: "12-Month Value",
                tone: "bg-white border-[#E5E7EB] text-[#121214]",
                onClick: () => onChangeTab("savings"),
              },
              {
                label: "Projected Savings",
                value: `₹${metrics.projectedMonthlySaving.toLocaleString("en-IN")}`,
                sub: `36m: ₹${metrics.projectedThirtySixSaving.toLocaleString("en-IN")}`,
                tone: "bg-[#FFF3ED] border-[#FFAC80] text-[#121214]",
                onClick: () => onChangeTab("savings"),
              },
              {
                label: "Realized Savings",
                value: `₹${metrics.totalRealizedSavings.toLocaleString("en-IN")}`,
                sub: "Effective-Date To-Date",
                tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
                onClick: () => onChangeTab("savings"),
              },
              {
                label: "Pending Approvals",
                value: String(pendingApprovalsList.length),
                sub: "Action Required",
                tone: "bg-blue-50 border-blue-200 text-blue-900",
                onClick: () => onChangeTab("approvals"),
              },
              {
                label: "Agreements Executed",
                value: String(metrics.agreementSentCount),
                sub: `${metrics.clientApprovedCount} Pending Exec`,
                tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
                onClick: () => onChangeTab("agreements"),
              },
              {
                label: "Upcoming Renewals",
                value: String(metrics.upcomingRenewalsCount),
                sub: "Within 180 Days",
                tone: "bg-blue-50 border-blue-200 text-blue-900",
                onClick: () => onChangeTab("lease-renewal"),
              },
              {
                label: "Total Billing Amount",
                value: `₹${metrics.totalBillingAmount.toLocaleString("en-IN")}`,
                sub: `${bills.length} Invoice(s)`,
                tone: "bg-[#121214] border-[#121214] text-white",
                onClick: () => onChangeTab("billing"),
              },
            ].map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={card.onClick}
                className={`text-left rounded-xl border p-3.5 transition hover:shadow-md hover:-translate-y-0.5 ${card.tone}`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                  {card.label}
                </div>
                <div className="text-lg sm:text-xl font-extrabold mt-1 tabular-nums truncate">
                  {card.value}
                </div>
                <div className="text-[10.5px] font-medium opacity-75 mt-0.5 truncate">
                  {card.sub}
                </div>
              </button>
            ))}
          </div>

          {/* ROW 2: 2 MAIN INTERACTIVE CHARTS (RENT BEFORE VS AFTER + MONTHLY SAVINGS TREND) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-7">
              <VerticalRentColumnChart
                title="Before Rent vs Revised / Target Rent"
                badgeText={`${cases.length} Stores`}
                items={metrics.rentComparisonItems}
                emptyText="Add a site or upload an Excel sheet to view rent comparison charts."
              />
            </div>

            <div className="xl:col-span-5">
              <SavingsTrendAreaChart
                title="Monthly Savings Trend (Actual & Projected)"
                badgeText={`${metrics.approved} Actual • ${metrics.underProgressCount} Projected`}
                points={metrics.savingsTrendPoints}
              />
            </div>
          </div>

          {/* ROW 3: 4 INTERACTIVE ANALYTICS CHARTS */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            <StageDonutChart
              title="1. Site Status Distribution"
              subtitle="Click segment to open filtered sites"
              badgeText={`${metrics.total} Sites`}
              centerValue={`${metrics.approved}/${metrics.total}`}
              centerLabel="Approved"
              segments={[
                {
                  label: "Under Discussion",
                  value: metrics.inDiscussion,
                  color: "#F59E0B",
                  onClick: () => {
                    setStageFilter("UNDER_DISCUSSION");
                    onChangeTab("sites");
                  },
                },
                {
                  label: "Approved",
                  value: metrics.approved,
                  color: "#059669",
                  onClick: () => {
                    setStageFilter("APPROVED");
                    onChangeTab("sites");
                  },
                },
                {
                  label: "Rejected",
                  value: metrics.rejected,
                  color: "#DC2626",
                  onClick: () => {
                    setStageFilter("REJECTED");
                    onChangeTab("sites");
                  },
                },
              ]}
            />

            <StageDonutChart
              title="2. Projected vs Actual vs Realized"
              subtitle="Savings progression comparison"
              badgeText="Savings Mix"
              centerValue={`₹${Math.round(
                (metrics.actualMonthlySaving + metrics.projectedMonthlySaving) / 1000
              )}k`}
              centerLabel="Monthly Mix"
              segments={[
                {
                  label: "Approved Monthly Saving",
                  value: Math.max(0, metrics.actualMonthlySaving),
                  displayValue: `₹${metrics.actualMonthlySaving.toLocaleString("en-IN")}/mo`,
                  color: "#059669",
                },
                {
                  label: "Projected Saving",
                  value: Math.max(0, metrics.projectedMonthlySaving),
                  displayValue: `₹${metrics.projectedMonthlySaving.toLocaleString("en-IN")}/mo`,
                  color: "#F59E0B",
                },
                {
                  label: "Realized To-Date",
                  value: Math.max(0, metrics.totalRealizedSavings),
                  displayValue: `₹${metrics.totalRealizedSavings.toLocaleString("en-IN")}`,
                  color: "#121214",
                },
              ]}
            />

            <StageDonutChart
              title="3. Agreement Completion Progress"
              subtitle="Document workflow statuses"
              badgeText={`${metrics.agreementSentCount} Executed`}
              centerValue={String(metrics.agreementSentCount)}
              centerLabel="Executed"
              segments={[
                {
                  label: "Executed",
                  value: metrics.agreementSentCount,
                  color: "#059669",
                  onClick: () => onChangeTab("agreements"),
                },
                {
                  label: "Pending Client Review",
                  value: pendingApprovalsList.length,
                  color: "#2563EB",
                  onClick: () => onChangeTab("approvals"),
                },
                {
                  label: "Client Approved / Finalizing",
                  value: metrics.clientApprovedCount,
                  color: "#F59E0B",
                  onClick: () => onChangeTab("agreements"),
                },
              ]}
            />

            <StageDonutChart
              title="4. Lease Renewal vs Negotiation"
              subtitle="Portfolio track mix"
              badgeText={`${metrics.leaseRenewalCount} Renewals`}
              centerValue={String(metrics.leaseRenewalCount)}
              centerLabel="Renewals"
              segments={[
                {
                  label: "Rent Negotiation",
                  value: cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION").length,
                  color: "#FF5800",
                  onClick: () => {
                    setTrackFilter("RENT_NEGOTIATION");
                    onChangeTab("sites");
                  },
                },
                {
                  label: "Lease Renewal",
                  value: metrics.leaseRenewalCount,
                  color: "#2563EB",
                  onClick: () => onChangeTab("lease-renewal"),
                },
              ]}
            />
          </div>

          {/* ROW 4: CLEAN PORTFOLIO SNAPSHOT TABLE (CLICK ROW -> SITE DETAIL PAGE) */}
          <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#121214]">
                  All Sites Portfolio Summary ({filteredCases.length})
                </h3>
                <p className="text-[11px] text-[#424242]">
                  Click any Store ID to open its dedicated Site Detail, Documents, Timeline &amp; Savings Page
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStageFilter("ALL");
                  setTrackFilter("ALL");
                  onChangeTab("sites");
                }}
                className="text-xs font-bold text-[#FF5800] hover:underline inline-flex items-center gap-1"
              >
                Inspect All Sites <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {filteredCases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8F9FA] p-6 text-center space-y-2">
                <p className="text-xs text-[#424242]">
                  No stores matching your filters under {user.email}.
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeTab("excel")}
                    className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Upload Excel Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab("submit")}
                    className="rounded-xl bg-[#121214] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Single Site
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#424242] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Store ID &amp; Name</th>
                      <th className="py-2.5 px-3">Assigned to Rental Portal</th>
                      <th className="py-2.5 px-3">Track</th>
                      <th className="py-2.5 px-3">Existing → Revised</th>
                      <th className="py-2.5 px-3">Realized / 36-Mo Saving</th>
                      <th className="py-2.5 px-3">Agreement Status</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F5F7]">
                    {filteredCases.map((c) => {
                      const tTheme = getCaseTrackTheme(c.caseTrack);
                      const isApproved = c.stage === "APPROVED";
                      const isRejected = c.stage === "REJECTED";
                      const revised =
                        isApproved && c.agreedRent ? c.agreedRent : c.targetRent;
                      const saving = Math.max(0, c.currentRent - revised);
                      const thirtySix = saving * 36;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelectedDetailCase(c)}
                          className={`hover:bg-[#FFF8F5] cursor-pointer transition ${tTheme.borderClass}`}
                        >
                          <td className="py-2.5 px-3">
                            <span
                              className="font-mono font-bold block hover:underline"
                              style={{ color: tTheme.hex }}
                            >
                              {c.propertyCode}
                            </span>
                            <span className="font-bold text-[#121214]">
                              {c.clientName}
                            </span>
                            <span className="block text-[10px] text-gray-500">
                              {c.city}{c.state ? `, ${c.state}` : ""}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-[#424242]">
                            <div>
                              Portal: <strong className="text-[#121214]">{formatDateIN(c.portalAssignedAt || c.createdAt)}</strong>
                            </div>
                            <div>
                              Desk: <strong className="text-[#121214]">{formatDateIN(c.originalVendorAssignedAt || c.vendorAssignedAt)}</strong>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <CaseTrackBadge
                              track={c.caseTrack}
                              daysToExpiry={c.daysToExpiry}
                            />
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            <div className="font-semibold text-[#121214]">
                              ₹{c.currentRent.toLocaleString("en-IN")}
                            </div>
                            <div className="font-bold text-[#FF5800]">
                              → ₹{revised.toLocaleString("en-IN")} ({c.approvedPercent ?? 0}%)
                            </div>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            <div className="text-[11px] font-bold text-[#121214]">
                              Realized: ₹{(c.savings?.realizedSavingsToDate ?? 0).toLocaleString("en-IN")}
                            </div>
                            <div className="font-bold text-emerald-700">
                              ₹{saving.toLocaleString("en-IN")}/mo • 36m: ₹
                              {thirtySix.toLocaleString("en-IN")}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <AgreementStatusBadge status={c.agreementStatus} />
                          </td>
                          <td className="py-2.5 px-3 space-y-1">
                            <StatusBadge stage={c.stage} clientMode />
                            {isRejected && (
                              <div className="text-[10px] text-red-700 font-semibold max-w-[160px] truncate">
                                {c.declineReason || "Landlord not ready"}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== PAGE 2: MY SITES DIRECTORY ==================== */}
      {tab === "sites" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-3.5 space-y-3 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#424242] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={siteSearch}
                  onChange={(e) => setSiteSearch(e.target.value)}
                  placeholder="Search Store ID, Name, City, Landlord..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] text-xs font-semibold text-[#121214] focus:outline-none focus:border-[#FF5800] focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    [
                      "ALL",
                      `All Tracks (${cases.length})`,
                      "bg-[#121214] text-white border-[#121214]",
                    ],
                    [
                      "RENT_NEGOTIATION",
                      `Rent Negotiation (${
                        cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION")
                          .length
                      })`,
                      "bg-[#FF5800] text-white border-[#FF5800]",
                    ],
                    [
                      "LEASE_RENEWAL",
                      `Lease Renewal (${
                        cases.filter((c) => c.caseTrack === "LEASE_RENEWAL")
                          .length
                      })`,
                      "bg-[#2563EB] text-white border-[#2563EB]",
                    ],
                  ] as const
                ).map(([tKey, tLabel, activeClasses]) => (
                  <button
                    key={tKey}
                    onClick={() => setTrackFilter(tKey)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                      trackFilter === tKey
                        ? activeClasses
                        : tKey === "LEASE_RENEWAL"
                        ? "bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD] hover:bg-[#DBEAFE]"
                        : tKey === "RENT_NEGOTIATION"
                        ? "bg-[#FFF3ED] text-[#C2410C] border-[#FFAC80] hover:bg-[#FFE6D9]"
                        : "bg-white text-[#424242] border-[#E5E7EB] hover:border-[#121214]"
                    }`}
                  >
                    {tLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["ALL", `All Sites (${cases.length})`],
                    ["UNDER_DISCUSSION", `Under Discussion (${metrics.inDiscussion})`],
                    ["APPROVED", `Approved (${metrics.approved})`],
                    ["REJECTED", `Rejected (${metrics.rejected})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => {
                      setStageFilter(key);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      stageFilter === key
                        ? "bg-[#121214] text-white border-[#121214]"
                        : "bg-[#F4F5F7] text-[#424242] border-transparent hover:text-[#121214]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={cityFilter}
                  onChange={(e) => {
                    setCityFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2.5 py-1.5 font-semibold"
                >
                  <option value="ALL">All Cities</option>
                  {metrics.uniqueCities.map((ct) => (
                    <option key={ct} value={ct}>{ct}</option>
                  ))}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as "NEWEST" | "SAVINGS_DESC" | "RENT_DESC")}
                  className="rounded-lg bg-[#F4F5F7] border border-[#E5E7EB] px-2.5 py-1.5 font-semibold"
                >
                  <option value="NEWEST">Sort: Newest Assigned</option>
                  <option value="SAVINGS_DESC">Sort: Highest Monthly Saving</option>
                  <option value="RENT_DESC">Sort: Highest Rent</option>
                </select>
              </div>
            </div>
          </div>

          {(stageFilter !== "ALL" ||
            trackFilter !== "ALL" ||
            cityFilter !== "ALL" ||
            siteSearch.trim()) && (
            <div className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#121214]">
                Showing <strong>{filteredCases.length}</strong> of{" "}
                <strong>{cases.length}</strong> total sites.
              </span>
              <button
                type="button"
                onClick={() => {
                  setStageFilter("ALL");
                  setTrackFilter("ALL");
                  setCityFilter("ALL");
                  setSiteSearch("");
                  setPage(1);
                }}
                className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1 text-[11px] font-bold"
              >
                Show All {cases.length} Sites
              </button>
            </div>
          )}

          {filteredCases.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFF3ED] text-[#FF5800] flex items-center justify-center mx-auto">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#121214]">
                No Matching Sites Found
              </h3>
              <p className="text-xs text-[#424242] max-w-md mx-auto">
                Try clearing filters or submit new commercial sites via form or
                Excel sheet.
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeTab("excel")}
                  className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Upload Excel
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab("submit")}
                  className="rounded-xl bg-[#121214] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Site Form
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {paginatedCases.map((c) => renderSiteCard(c))}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between bg-white border border-[#E5E7EB] rounded-xl px-4 py-2.5 text-xs">
                  <span className="text-[#424242] font-semibold">
                    Page {page} of {totalPages} ({filteredCases.length} stores)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg bg-[#F4F5F7] px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded-lg bg-[#121214] text-white px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== LEASE RENEWAL DEDICATED MODULE ==================== */}
      {tab === "lease-renewal" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
                Lease Renewal Center (Supports 0% Rent-Unchanged Renewals)
              </div>
              <h2 className="text-base font-extrabold mt-0.5">
                Active &amp; Upcoming Lease Renewals ({cases.filter((c) => c.caseTrack === "LEASE_RENEWAL" || (typeof c.daysToExpiry === "number" && c.daysToExpiry <= 180)).length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                void exportPortfolioExcel({
                  cases,
                  bills,
                  role: "CLIENT",
                  preset: "LEASE_RENEWAL",
                })
              }
              className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Lease Renewal Excel
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {cases
              .filter(
                (c) =>
                  c.caseTrack === "LEASE_RENEWAL" ||
                  (typeof c.daysToExpiry === "number" && c.daysToExpiry <= 180)
              )
              .map((c) => renderSiteCard(c))}
          </div>
        </div>
      )}

      {/* ==================== PENDING APPROVALS QUEUE ==================== */}
      {tab === "approvals" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#EFF6FF] border border-[#93C5FD] p-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-[#1D4ED8]">
                Pending Client Document &amp; Agreement Approvals ({pendingApprovalsList.length})
              </h2>
              <p className="text-xs text-[#424242]">
                Review drafted Lease Renewal Agreements and Rent Addendums. Note: Client Approval is distinct from final legal execution.
              </p>
            </div>
          </div>
          {pendingApprovalsList.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-10 text-center text-xs text-[#424242]">
              No agreement or addendum drafts are currently pending your approval.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pendingApprovalsList.map((c) => renderSiteCard(c))}
            </div>
          )}
        </div>
      )}

      {/* ==================== SAVINGS SUMMARY ENGINE VIEW ==================== */}
      {tab === "savings" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {[
              ["Projected Monthly Saving", `₹${metrics.projectedMonthlySaving.toLocaleString("en-IN")}`, "Under Discussion"],
              ["Approved Monthly Saving", `₹${metrics.actualMonthlySaving.toLocaleString("en-IN")}`, `${metrics.approved} Approved Stores`],
              ["36-Month Total Saving", `₹${metrics.actualThirtySixSaving.toLocaleString("en-IN")}`, "Full Lease Projection"],
              ["Realized Savings To-Date", `₹${metrics.totalRealizedSavings.toLocaleString("en-IN")}`, "Effective-Date Prorated"],
            ].map(([lbl, val, sub]) => (
              <div key={lbl} className="rounded-xl bg-white border border-[#E5E7EB] p-4">
                <div className="text-[10px] font-bold uppercase text-[#424242]">{lbl}</div>
                <div className="text-xl font-extrabold text-[#121214] mt-1 tabular-nums">{val}</div>
                <div className="text-[11px] text-[#FF5800] font-semibold mt-0.5">{sub}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-[10px] uppercase text-[#424242]">
                <tr>
                  <th className="py-2.5 px-3">Store Code &amp; Name</th>
                  <th className="py-2.5 px-3">Portal Assigned</th>
                  <th className="py-2.5 px-3">Existing Rent</th>
                  <th className="py-2.5 px-3">Revised Rent</th>
                  <th className="py-2.5 px-3">Monthly / Annual</th>
                  <th className="py-2.5 px-3">36-Mo Lease Total</th>
                  <th className="py-2.5 px-3">Effective From</th>
                  <th className="py-2.5 px-3">Realized To-Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F5F7]">
                {cases.map((c) => {
                  const sv = c.savings;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedDetailCase(c)}
                      className="hover:bg-[#FFF8F5] cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-bold text-[#121214]">
                        <span className="font-mono text-[#FF5800] block">{c.propertyCode}</span>
                        {c.clientName}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {formatDateIN(c.portalAssignedAt || c.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        ₹{c.currentRent.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-bold text-[#FF5800]">
                        ₹{(sv?.oneMonthRevisedRent ?? c.agreedRent ?? c.targetRent).toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        <div>₹{(sv?.monthlySavings ?? 0).toLocaleString("en-IN")}/mo</div>
                        <div className="text-[10px] text-gray-500">
                          ₹{(sv?.annualSavings ?? 0).toLocaleString("en-IN")}/yr
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-bold text-emerald-700">
                        ₹{(sv?.thirtySixMonthSavings ?? 0).toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        {c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Upon Approval"}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-extrabold text-[#121214]">
                        ₹{(sv?.realizedSavingsToDate ?? 0).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== BILLING & INVOICES VIEW ==================== */}
      {tab === "billing" && (
        <AccountsBillsView
          bills={bills}
          cases={cases}
          onRefresh={onRefresh}
          readOnly
          role="CLIENT"
          settings={settings}
        />
      )}

      {/* ==================== REPORTS & EXECUTIVE PDF / EXCEL HUB ==================== */}
      {tab === "reports" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
                Management Reporting &amp; Export Center
              </div>
              <h2 className="text-base font-extrabold mt-0.5">
                Multi-Sheet Excel Workbooks &amp; Executive PDF Reports
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPdfPreviewUrl("/api/cases/summary-pdf")}
                className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Executive PDF
              </button>
              <a
                href="/api/cases/summary-pdf?download=1"
                className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {REPORT_PRESETS.filter((p) => !p.adminOnly).map((preset) => (
              <div
                key={preset.id}
                className="rounded-xl bg-white border border-[#E5E7EB] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-xs text-[#121214]">{preset.title}</div>
                  <div className="text-[11px] text-[#424242] mt-0.5">{preset.description}</div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-[#F4F5F7]">
                  <button
                    type="button"
                    onClick={async () => {
                      await exportPortfolioExcel({
                        cases,
                        bills,
                        role: "CLIENT",
                        preset: preset.id as ReportPreset,
                        ownerName: user.name,
                      });
                      setToast(`Downloaded ${preset.title} (.xlsx)`);
                      setTimeout(() => setToast(null), 3000);
                    }}
                    className="flex-1 rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white py-1.5 px-3 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition"
                  >
                    <Download className="w-3 h-3" />
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPdfPreviewUrl(
                        `/api/cases/summary-pdf?title=${encodeURIComponent(preset.title)}${
                          preset.id === "UNDER_DISCUSSION"
                            ? "&stage=IN_DISCUSSION"
                            : preset.id === "APPROVED"
                            ? "&stage=APPROVED"
                            : preset.id === "REJECTED"
                            ? "&stage=REJECTED"
                            : preset.id === "LEASE_RENEWAL"
                            ? "&track=LEASE_RENEWAL"
                            : ""
                        }`
                      )
                    }
                    className="rounded-lg bg-[#F4F5F7] hover:bg-[#E5E7EB] text-[#121214] py-1.5 px-3 text-[11px] font-bold"
                  >
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== NOTIFICATIONS & REMINDERS ==================== */}
      {tab === "notifications" && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#F4F5F7] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#FF5800]" />
              <span className="text-xs font-extrabold text-[#121214]">
                Notifications &amp; Operational Reminders ({notifications.length})
              </span>
            </div>
            {onMarkNotificationsRead && unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkNotificationsRead()}
                className="rounded-lg bg-[#F4F5F7] hover:bg-[#E5E7EB] px-3 py-1 text-[11px] font-bold text-[#121214]"
              >
                Mark All Read
              </button>
            )}
          </div>
          <div className="divide-y divide-[#F4F5F7]">
            {notifications.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#424242]">
                No notifications yet. You will be alerted on negotiation milestones, drafts sent, approvals, lease expiries, and invoices.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-3.5 flex items-start justify-between gap-3 ${
                    !n.isRead ? "bg-[#FFF8F5]" : "bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-[#FF5800]" />}
                      <span className="text-xs font-bold text-[#121214]">{n.title}</span>
                      <span className="text-[10px] font-mono text-gray-400">
                        {formatDateIN(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#424242] mt-0.5">{n.message}</p>
                  </div>
                  {n.caseId && (
                    <button
                      type="button"
                      onClick={() => {
                        const match = cases.find((c) => c.id === n.caseId);
                        if (match) setSelectedDetailCase(match);
                      }}
                      className="rounded-lg bg-[#F4F5F7] px-2.5 py-1 text-[10px] font-bold text-[#121214] shrink-0"
                    >
                      Open Site →
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== PAGE 3: LIVE TIMELINE & STATUS UPDATES ==================== */}
      {tab === "timeline" && (
        <div className="space-y-4">
          <ClientStatusTimelineChart
            cases={cases}
            onSelectAgreement={(c) => setAgreementCase(c)}
          />
        </div>
      )}

      {/* ==================== PAGE 4: LEGAL AGREEMENTS & ADDENDUMS ==================== */}
      {tab === "agreements" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-white border border-[#E5E7EB] p-4">
              <div className="text-[10px] font-bold uppercase text-[#424242]">
                Approved Deals Eligible
              </div>
              <div className="text-2xl font-extrabold text-[#121214] mt-1 tabular-nums">
                {metrics.approved}
              </div>
            </div>
            <div className="rounded-xl bg-[#121214] text-white p-4">
              <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                Executed &amp; Sent to You
              </div>
              <div className="text-2xl font-extrabold mt-1 tabular-nums">
                {metrics.agreementSentCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#FF5800] text-white p-4">
              <div className="text-[10px] font-bold uppercase text-white/85">
                Blank-Letterhead Format
              </div>
              <div className="text-sm font-extrabold mt-1">
                Print Directly on Company Letterhead
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7]">
            {cases.filter(
              (c) =>
                c.stage === "APPROVED" ||
                c.agreementStatus !== "NONE" ||
                c.caseTrack === "LEASE_RENEWAL"
            ).length === 0 ? (
              <div className="p-10 text-center text-xs text-[#424242]">
                No agreements yet. Once a site negotiation or renewal is
                drafted or approved, its legal instrument appears here.
              </div>
            ) : (
              cases
                .filter(
                  (c) =>
                    c.stage === "APPROVED" ||
                    c.agreementStatus !== "NONE" ||
                    c.caseTrack === "LEASE_RENEWAL"
                )
                .map((c) => {
                  const tTheme = getCaseTrackTheme(c.caseTrack);
                  const rev = c.agreedRent ?? c.currentRent;
                  return (
                    <div
                      key={c.id}
                      className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${tTheme.borderClass}`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="font-mono text-xs font-bold"
                            style={{ color: tTheme.hex }}
                          >
                            {c.propertyCode}
                          </span>
                          <CaseTrackBadge track={c.caseTrack} />
                          <AgreementStatusBadge status={c.agreementStatus} />
                          {c.caseTrack === "LEASE_RENEWAL" &&
                            (c.approvedPercent ?? 0) === 0 && (
                              <span className="rounded-full bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                                Rent Unchanged — Renewal Agreement
                              </span>
                            )}
                        </div>
                        <div className="text-sm font-extrabold text-[#121214]">
                          {c.clientName}
                        </div>
                        <div className="text-xs text-[#424242]">
                          Prior ₹{c.currentRent.toLocaleString("en-IN")} →
                          Revised ₹{rev.toLocaleString("en-IN")} (
                          {c.approvedPercent ?? 0}% saved) • From:{" "}
                          <strong>
                            {c.revisedRentEffectiveDate ||
                              c.agreementEffectiveDate ||
                              "Upon Execution"}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {c.agreementStatus === "SENT_TO_CLIENT" ? (
                          <button
                            type="button"
                            onClick={() => setAgreementCase(c)}
                            className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            Review &amp; Approve Draft
                          </button>
                        ) : c.agreementStatus === "APPROVED_SENT" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setAgreementCase(c)}
                              className="rounded-xl bg-[#121214] hover:bg-black text-white px-3.5 py-2 text-xs font-bold"
                            >
                              View Executed Text
                            </button>
                            <a
                              href={`/api/cases/${c.id}/agreement/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Official PDF (Blank Letterhead Top)
                            </a>
                          </>
                        ) : (
                          <span className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] text-[#C2410C] px-3 py-1.5 text-xs font-bold">
                            {c.agreementStatus === "PENDING_ADMIN"
                              ? "Draft Under Portal Review"
                              : "Agreement Drafting Underway"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      )}

      {/* ==================== PAGE 5: EXCEL BULK SITE UPLOAD ==================== */}
      {tab === "excel" && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6 sm:p-7 space-y-5 max-w-5xl">
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setFormError(null);
              setExcelFileName(file.name);
              try {
                const buf = await file.arrayBuffer();
                const parsed = await parseSiteExcelBuffer(buf);
                if (parsed.length === 0) {
                  setFormError(
                    "No valid site rows detected in the uploaded Excel sheet."
                  );
                  setExcelPreview([]);
                  return;
                }
                setExcelPreview(parsed);
              } catch {
                setFormError(
                  "Could not read Excel/CSV file. Use our sample template format."
                );
                setExcelPreview([]);
              }
            }}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF5800]">
                Bulk Client Upload • {user.name}
              </div>
              <h2 className="text-lg font-extrabold text-[#121214] mt-0.5">
                Upload Stores via Excel Sheet (.XLSX / .CSV)
              </h2>
              <p className="text-xs text-[#424242] mt-0.5">
                Upload multiple stores at once. Sites within 180 days of expiry
                are auto-tagged{" "}
                <strong className="text-[#2563EB]">Lease Renewal</strong>; active
                leases are auto-tagged{" "}
                <strong className="text-[#FF5800]">Rent Negotiation</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await downloadSampleSitesExcel(false);
                  setToast("Downloaded sample Client Store Excel template.");
                  setTimeout(() => setToast(null), 3500);
                }}
                className="rounded-xl bg-[#F4F5F7] hover:bg-[#E5E7EB] border border-[#E5E7EB] px-3.5 py-2 text-xs font-bold text-[#121214] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#FF5800]" />
                Sample Template
              </button>
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {excelFileName ? "Choose Another File" : "Select Excel File"}
              </button>
            </div>
          </div>

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          {excelPreview.length === 0 ? (
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="w-full rounded-2xl border-2 border-dashed border-[#E5E7EB] hover:border-[#FF5800] bg-[#F8F9FA] p-12 text-center space-y-2.5 transition group"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#FFF3ED] text-[#FF5800] flex items-center justify-center mx-auto group-hover:scale-105 transition">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div className="text-sm font-extrabold text-[#121214]">
                Click to Upload Your Sites Excel Sheet
              </div>
              <p className="text-xs text-[#424242] max-w-md mx-auto">
                Supports Store ID, Store Name, Address, City, State, PIN,
                Landlord Name &amp; Contact, Existing Rent, Target Rent, Live
                Date, and Lease End Date.
              </p>
            </button>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#121214]">
                  Previewing {excelPreview.length} sites from{" "}
                  <span className="font-mono text-[#FF5800]">
                    {excelFileName}
                  </span>
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-bold text-[#FF5800]">
                    {
                      excelPreview.filter(
                        (r) => r.predictedTrack === "RENT_NEGOTIATION"
                      ).length
                    }{" "}
                    Rent Negotiation
                  </span>
                  <span className="text-[11px] font-bold text-[#2563EB]">
                    {
                      excelPreview.filter(
                        (r) => r.predictedTrack === "LEASE_RENEWAL"
                      ).length
                    }{" "}
                    Lease Renewal
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] overflow-x-auto max-h-[340px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F5F7] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#424242] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Store ID</th>
                      <th className="py-2.5 px-3">Store / Premises</th>
                      <th className="py-2.5 px-3">Auto Track</th>
                      <th className="py-2.5 px-3">City / Address</th>
                      <th className="py-2.5 px-3">Existing Rent</th>
                      <th className="py-2.5 px-3">Target Rent</th>
                      <th className="py-2.5 px-3">Live / End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F5F7]">
                    {excelPreview.map((r, i) => {
                      const isRen = r.predictedTrack === "LEASE_RENEWAL";
                      return (
                        <tr
                          key={`${r.propertyCode}-${i}`}
                          className={
                            isRen
                              ? "border-l-4 border-l-[#2563EB]"
                              : "border-l-4 border-l-[#FF5800]"
                          }
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-[#121214]">
                            {r.propertyCode}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#121214]">
                              {r.clientName}
                            </div>
                            <div className="text-[10.5px] text-[#424242]">
                              {r.landlordName || "—"}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <CaseTrackBadge track={r.predictedTrack} />
                          </td>
                          <td className="py-2.5 px-3 max-w-[200px] truncate text-[#424242]">
                            {r.area}
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums text-[#121214]">
                            ₹{r.currentRent.toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums text-[#FF5800]">
                            ₹{r.targetRent.toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[10.5px] text-[#424242]">
                            {r.liveDate || "—"}
                            {r.leaseEndDate ? ` → ${r.leaseEndDate}` : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setExcelPreview([]);
                    setExcelFileName("");
                    if (excelInputRef.current) excelInputRef.current.value = "";
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-bold text-[#424242] hover:text-[#121214]"
                >
                  Clear File
                </button>
                <button
                  type="button"
                  disabled={excelSubmitting}
                  onClick={async () => {
                    setFormError(null);
                    setExcelSubmitting(true);
                    try {
                      const res = await fetch("/api/cases", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          rows: excelPreview.map((r) => ({
                            propertyCode: r.propertyCode,
                            clientName: r.clientName,
                            premisesType: r.premisesType,
                            carpetAreaSqFt: r.carpetAreaSqFt,
                            landlordName: r.landlordName,
                            landlordPan: r.landlordPan,
                            landlordGstin: r.landlordGstin,
                            agreementRegNo: r.agreementRegNo,
                            area: r.area,
                            propertyAddress: r.propertyAddress,
                            city: r.city,
                            state: r.state,
                            pincode: r.pincode,
                            wardZone: r.wardZone,
                            storePhone: r.storePhone,
                            landlordPhone: r.landlordPhone,
                            currentRent: r.currentRent,
                            securityDeposit: r.securityDeposit,
                            targetRent: r.targetRent,
                            liveDate: r.liveDate,
                            leaseEndDate: r.leaseEndDate,
                            leaseTermMonths: r.leaseTermMonths,
                            notes: r.notes,
                          })),
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        setFormError(
                          data.error || "Could not submit Excel sites."
                        );
                        return;
                      }
                      setExcelPreview([]);
                      setExcelFileName("");
                      if (excelInputRef.current)
                        excelInputRef.current.value = "";
                      await onRefresh();
                      onChangeTab("sites");
                      setToast(
                        `Submitted ${data.importedCount} sites from Excel sheet!`
                      );
                      setTimeout(() => setToast(null), 4000);
                    } catch {
                      setFormError("Network error while importing Excel rows.");
                    } finally {
                      setExcelSubmitting(false);
                    }
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {excelSubmitting
                    ? "Submitting Sites..."
                    : `Submit ${excelPreview.length} Sites to Portal`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== PAGE 6: SINGLE SITE FORM ==================== */}
      {tab === "submit" && (
        <form
          onSubmit={handleSubmitSite}
          className="rounded-2xl bg-white border border-[#E5E7EB] p-6 sm:p-7 space-y-6 max-w-4xl"
        >
          <div className="border-b border-[#E5E7EB] pb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF5800]">
                Client Submission • {user.name}
              </div>
              <h2 className="text-lg font-extrabold text-[#121214] mt-0.5">
                Submit Store / Site for Rent Reduction
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeTab("excel")}
              className="rounded-xl bg-[#F4F5F7] hover:bg-[#E5E7EB] px-3.5 py-2 text-xs font-bold text-[#121214] inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#FF5800]" />
              Switch to Excel Upload
            </button>
          </div>

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          {/* Section 1: Store & Premises Classification */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#121214]">
              1. Store / Premises Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Store / Site ID
                </label>
                <input
                  value={propertyCode}
                  onChange={(e) => setPropertyCode(e.target.value)}
                  placeholder="Auto e.g. SITE-101"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono text-[#121214] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#424242] mb-1">
                  Store / Premises Name *
                </label>
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Andheri Flagship Retail Outlet"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-semibold text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Property Category
                </label>
                <select
                  value={premisesType}
                  onChange={(e) => setPremisesType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-semibold text-[#121214] focus:outline-none"
                >
                  {PREMISES_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Carpet Area (Sq. Ft.)
                </label>
                <input
                  type="number"
                  min="0"
                  value={carpetAreaSqFt}
                  onChange={(e) => setCarpetAreaSqFt(e.target.value)}
                  placeholder="e.g. 1450"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Site Contact Number
                </label>
                <input
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  placeholder="+91 22 4000 0000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Registered Premises Address */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#121214]">
              2. Registered Premises Address (Government Format)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Locality / Short Address *
                </label>
                <input
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Andheri East"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#424242] mb-1">
                  Complete Registered Address *
                </label>
                <input
                  required
                  value={propertyAddress}
                  onChange={(e) => setPropertyAddress(e.target.value)}
                  placeholder="Shop 4 & 5, Ground Floor, Commercial Plaza, Saki Vihar Road"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  City / District *
                </label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Mumbai"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  State / UT *
                </label>
                <select
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  PIN Code *
                </label>
                <input
                  required
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="400072"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Municipal Ward / Zone
                </label>
                <input
                  value={wardZone}
                  onChange={(e) => setWardZone(e.target.value)}
                  placeholder="e.g. K/East Ward"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Lessor & Govt Lease Registration */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#121214]">
              3. Landlord / Lessor &amp; Agreement Registration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Landlord / Lessor Name *
                </label>
                <input
                  required
                  value={landlordName}
                  onChange={(e) => setLandlordName(e.target.value)}
                  placeholder="Legal Owner Name"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Landlord Contact No *
                </label>
                <input
                  required
                  value={landlordPhone}
                  onChange={(e) => setLandlordPhone(e.target.value)}
                  placeholder="+91 98201 00000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Leave &amp; License / Reg. No.
                </label>
                <input
                  value={agreementRegNo}
                  onChange={(e) => setAgreementRegNo(e.target.value)}
                  placeholder="MH-MUM-2024-8821"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Lease Start / Live Date
                </label>
                <input
                  type="date"
                  value={liveDate}
                  onChange={(e) => setLiveDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Landlord PAN (Optional)
                </label>
                <input
                  maxLength={10}
                  value={landlordPan}
                  onChange={(e) => setLandlordPan(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono uppercase text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Landlord GSTIN (Optional)
                </label>
                <input
                  maxLength={15}
                  value={landlordGstin}
                  onChange={(e) =>
                    setLandlordGstin(e.target.value.toUpperCase())
                  }
                  placeholder="27ABCDE1234F1Z5"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white font-mono uppercase text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Lease Tenure (Months)
                </label>
                <input
                  type="number"
                  min="1"
                  value={leaseTermMonths}
                  onChange={(e) => setLeaseTermMonths(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-[#121214] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Financials */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#121214]">
              4. Commercial Rent &amp; Reduction Target
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Existing Monthly Rent (₹) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={currentRent}
                  onChange={(e) => setCurrentRent(e.target.value)}
                  placeholder="e.g. 150000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-sm font-bold text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Security Deposit Held (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                  placeholder="e.g. 600000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-sm font-semibold text-[#121214] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#424242] mb-1">
                  Requested Target Rent (₹/mo) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={targetRent}
                  onChange={(e) => setTargetRent(e.target.value)}
                  placeholder="e.g. 120000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-sm font-bold text-[#FF5800] focus:outline-none"
                />
              </div>
            </div>

            {numericCurrent > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#424242]">
                    Quick Target:
                  </span>
                  {[10, 15, 20, 25].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyTargetPreset(pct)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F4F5F7] hover:bg-[#FFF3ED] text-[#121214] hover:text-[#FF5800] transition"
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
                {numericTarget > 0 && (
                  <span className="text-xs font-bold text-emerald-700">
                    Projected Cut: {previewReductionPct}% (₹
                    {Math.max(0, numericCurrent - numericTarget).toLocaleString(
                      "en-IN"
                    )}
                    /mo)
                  </span>
                )}
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#424242] mb-1 text-xs">
                Justification / Remarks
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Market benchmark comparison in same ward, lower footfall, lease renewal alignment..."
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white text-xs text-[#121214] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onChangeTab("overview")}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-bold text-[#424242] hover:text-[#121214]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Submitting Request..." : "Submit Site Request"}
            </button>
          </div>
        </form>
      )}

      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full h-[86vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-[#121214] text-white px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold">Executive Management PDF Preview</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const f = document.getElementById("client-pdf-frame") as HTMLIFrameElement | null;
                    f?.contentWindow?.print();
                  }}
                  className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Printer className="w-3 h-3" /> Print
                </button>
                <a
                  href={`${pdfPreviewUrl}${pdfPreviewUrl.includes("?") ? "&" : "?"}download=1`}
                  className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewUrl(null)}
                  className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 text-[11px] font-bold"
                >
                  Close
                </button>
              </div>
            </div>
            <iframe
              id="client-pdf-frame"
              src={pdfPreviewUrl}
              className="flex-1 w-full bg-[#F4F5F7]"
              title="Executive Report Preview"
            />
          </div>
        </div>
      )}

      {agreementCase && (
        <AgreementDraftModal
          siteCase={agreementCase}
          role="CLIENT"
          onClose={() => setAgreementCase(null)}
          onSaved={async () => {
            await onRefresh();
          }}
        />
      )}
    </div>
  );
}
