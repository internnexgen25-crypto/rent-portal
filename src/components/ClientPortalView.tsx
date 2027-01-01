"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  Calendar,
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
  RefreshCw,
  X,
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
import { getEffectiveSavingsBaseline } from "@/lib/savingsEngine";
import PdfPreviewModal from "./PdfPreviewModal";
import {
  AgreementStatusBadge,
  CaseTrackBadge,
  getCaseTrackTheme,
  StatusBadge,
} from "./StatusBadge";
import { PortalModal } from "./PortalModal";
import {
  AnimatedSavingNumber,
  ClientStatusTimelineChart,
  SavingsTrendAreaChart,
  StageDonutChart,
  VerticalRentColumnChart,
  ZomatoSiteTracker,
} from "./PortalCharts";
import { AgreementDraftModal } from "./AgreementDraftModal";
import { SiteDetailView } from "./SiteDetailView";
import { AccountsBillsView } from "./AccountsBillsView";

export type ClientTab =
  | "overview"
  | "sites"
  | "timeline"
  | "agreements"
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
  const [agSubTab, setAgSubTab] = useState<"agreements" | "billing">("agreements");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [agreementCase, setAgreementCase] = useState<NegotiationCase | null>(
    null
  );
  const [showRenewalPopup, setShowRenewalPopup] = useState(false);
  const [confirmingRenewalId, setConfirmingRenewalId] = useState<string | null>(
    null
  );
  const [chalkReplayKey, setChalkReplayKey] = useState(0);

  const nearExpiryConfirmNeeded = useMemo(
    () =>
      cases
        .filter(
          (c) =>
            c.stage !== "REJECTED" &&
            typeof c.daysToExpiry === "number" &&
            c.daysToExpiry <= 125 &&
            !c.leaseRenewalEnabled
        )
        .sort((a, b) => (a.daysToExpiry ?? 999) - (b.daysToExpiry ?? 999)),
    [cases]
  );

  // Regular popup scheduler (every 30 mins if snoozed) + automated 24h email/notification trigger
  useEffect(() => {
    if (nearExpiryConfirmNeeded.length === 0) {
      setShowRenewalPopup(false);
      return;
    }
    const snoozeKey = `rp_client_renewal_snooze_${user.id}`;
    const checkAndShow = () => {
      try {
        const until = Number(localStorage.getItem(snoozeKey) || "0");
        if (!until || Date.now() >= until) {
          setShowRenewalPopup(true);
        }
      } catch {
        setShowRenewalPopup(true);
      }
    };
    checkAndShow();
    const timer = setInterval(checkAndShow, 30 * 60 * 1000);

    void fetch("/api/alerts/renewal-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "AUTO_CHECK" }),
    }).catch(() => null);

    return () => clearInterval(timer);
  }, [nearExpiryConfirmNeeded.length, user.id]);

  const handleSnoozeRenewalPopup = () => {
    try {
      localStorage.setItem(
        `rp_client_renewal_snooze_${user.id}`,
        String(Date.now() + 30 * 60 * 1000)
      );
    } catch {
      // ignore storage failure
    }
    setShowRenewalPopup(false);
  };

  const handleConfirmRenewalWithAdmin = async (c: NegotiationCase) => {
    setConfirmingRenewalId(c.id);
    try {
      const res = await fetch("/api/alerts/renewal-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLIENT_CONFIRM",
          caseId: c.id,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setToast(d.error || "Could not confirm lease renewal with Admin.");
        setTimeout(() => setToast(null), 4000);
        return;
      }
      await onRefresh();
      setToast(
        `Lease renewal confirmed for ${c.propertyCode}! Admin notified via Email & Portal.`
      );
      setTimeout(() => setToast(null), 5000);
    } finally {
      setConfirmingRenewalId(null);
    }
  };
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

    // Card 1: Projected Saving for under-discussion stores (monthly + lease-left)
    const projectedMonthlySaving = underDiscussionCases.reduce((s, c) => {
      const base = getEffectiveSavingsBaseline(c);
      const targetOrDiscuss =
        c.agreedRent && c.agreedRent < base ? c.agreedRent : c.targetRent;
      return (
        s +
        (c.savings?.projectedMonthlySavings ?? Math.max(0, base - targetOrDiscuss))
      );
    }, 0);

    // Card 2: Actual negotiated saving (Approved stores)
    const actualMonthlySaving = approvedCases.reduce(
      (s, c) =>
        s +
        (c.savings?.monthlySavings ??
          Math.max(
            0,
            getEffectiveSavingsBaseline(c) - (c.agreedRent ?? c.currentRent)
          )),
      0
    );
    const projectedRemainingLeaseSaving = underDiscussionCases.reduce((s, c) => {
      const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
      const base = getEffectiveSavingsBaseline(c);
      const targetOrDiscuss =
        c.agreedRent && c.agreedRent < base ? c.agreedRent : c.targetRent;
      const monthly = Math.max(0, base - targetOrDiscuss);
      return s + (c.savings?.projectedRemainingLeaseSavings ?? monthly * remMonths);
    }, 0);
    const actualRemainingLeaseSaving = approvedCases.reduce((s, c) => {
      const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
      const base = getEffectiveSavingsBaseline(c);
      const monthly = Math.max(0, base - (c.agreedRent ?? c.currentRent));
      return s + (c.savings?.remainingLeaseSavings ?? monthly * remMonths);
    }, 0);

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
      const base = getEffectiveSavingsBaseline(c);
      const eff =
        c.stage === "APPROVED" && c.agreedRent
          ? c.agreedRent
          : c.agreedRent && c.agreedRent < base
            ? c.agreedRent
            : c.targetRent;
      const saved =
        (c.stage === "APPROVED"
          ? c.savings?.monthlySavings
          : c.savings?.projectedMonthlySavings) ?? Math.max(0, base - eff);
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
      projectedRemainingLeaseSaving,
      actualMonthlySaving,
      actualAnnualSaving: actualMonthlySaving * 12,
      actualThirtySixSaving: actualMonthlySaving * 36,
      actualRemainingLeaseSaving,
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
    const effBaseline = getEffectiveSavingsBaseline(c);
    const revisedRent = isApproved
      ? c.agreedRent ?? c.currentRent
      : c.agreedRent && c.agreedRent < effBaseline
        ? c.agreedRent
        : c.targetRent;
    const savingAmount =
      (isApproved
        ? c.savings?.monthlySavings
        : c.savings?.projectedMonthlySavings) ??
      Math.max(0, effBaseline - revisedRent);
    const hasProposedRenewalSaving =
      c.caseTrack === "LEASE_RENEWAL" &&
      Boolean(c.proposedRent && c.proposedRent > c.currentRent) &&
      savingAmount > 0;
    const sixMonthBillingSaving = savingAmount * 6;
    const remLeaseMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
    const remainingLeaseTotalSaving = isApproved
      ? c.savings?.remainingLeaseSavings ?? savingAmount * remLeaseMonths
      : c.savings?.projectedRemainingLeaseSavings ?? savingAmount * remLeaseMonths;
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
            {c.caseTrack === "LEASE_RENEWAL" &&
              c.proposedRent &&
              c.proposedRent > c.currentRent && (
                <div className="text-[10.5px] font-bold text-indigo-700 tabular-nums">
                  LL Proposed: ₹{c.proposedRent.toLocaleString("en-IN")}
                </div>
              )}
            <div className="text-[11px] font-bold text-[#FF5800] tabular-nums">
              {isApproved
                ? !hasProposedRenewalSaving && revisedRent > c.currentRent
                  ? `Renewed: ₹${revisedRent.toLocaleString("en-IN")}`
                  : `Revised: ₹${revisedRent.toLocaleString("en-IN")}`
                : `Target: ₹${revisedRent.toLocaleString("en-IN")}`}
            </div>
            {isApproved && !hasProposedRenewalSaving && revisedRent > c.currentRent ? (
              <>
                <div className="text-[10px] font-bold text-amber-700 tabular-nums mt-0.5">
                  Renewal Escalation: +₹
                  {(revisedRent - c.currentRent).toLocaleString("en-IN")}/mo (+
                  {Number((((revisedRent - c.currentRent) / c.currentRent) * 100).toFixed(1))}%)
                </div>
                <div className="text-[10px] font-bold text-[#121214] tabular-nums">
                  Renewal Term: {remLeaseMonths}m
                </div>
              </>
            ) : (
              <>
                <div className="text-[10px] font-bold text-emerald-700 tabular-nums mt-0.5">
                  {isApproved ? "Saved" : "Projected"}: ₹
                  {savingAmount.toLocaleString("en-IN")}/mo
                </div>
                <div className="text-[10px] font-bold text-[#121214] tabular-nums">
                  Lease Left ({remLeaseMonths}m): ₹{remainingLeaseTotalSaving.toLocaleString("en-IN")}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Site Lease, Portal Date & Billing Window Grid (No Internal Steps) */}
        <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
          <div>
            <span className="text-gray-500 block">Site Given to Portal</span>
            <span className="font-bold text-[#121214]">
              {formatDateIN(c.portalAssignedAt || c.createdAt)}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Lease Tenure</span>
            <span className="font-bold text-[#121214]">
              {c.leaseTermMonths || 36} Months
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
            <span className="text-gray-500 block">Negotiated Rent From</span>
            <span className="font-bold text-[#FF5800]">
              {isApproved ? revisedFromLabel : "Upon Approval"}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Lease-Left Total ({remLeaseMonths}m)</span>
            <span className="font-extrabold text-[#FF5800] tabular-nums">
              ₹{remainingLeaseTotalSaving.toLocaleString("en-IN")}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Landlord</span>
            <span className="font-semibold text-[#121214]">
              {c.landlordName || "—"}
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
              <div className="flex items-center sm:justify-end gap-1.5">
                {c.billId && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPdfPreviewUrl(`/api/bills/${c.billId}/pdf`)}
                      className="rounded-lg bg-white border border-[#E5E7EB] hover:border-[#FF5800] text-[#121214] px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 transition"
                    >
                      <Eye className="w-3 h-3 text-[#FF5800]" />
                      Preview
                    </button>
                    <a
                      href={`/api/bills/${c.billId}/pdf?download=1`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
                    >
                      <ReceiptIndianRupee className="w-3.5 h-3.5" />
                      Tax Invoice PDF
                    </a>
                  </>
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

        {/* Zomato-Style Live Order Tracker */}
        <ZomatoSiteTracker
          siteCase={c}
          onReviewAgreement={setAgreementCase}
          compact
        />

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
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAgreementCase(c)}
                className="rounded-lg bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-[11px] font-bold"
              >
                View Agreement
              </button>
              <button
                type="button"
                onClick={() => setPdfPreviewUrl(`/api/cases/${c.id}/agreement/pdf`)}
                className="rounded-lg bg-white text-[#121214] hover:bg-[#FFF3ED] px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Eye className="w-3 h-3 text-[#FF5800]" />
                Preview PDF
              </button>
              <a
                href={`/api/cases/${c.id}/agreement/pdf?download=1`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                title="Blank top margin reserved for printing on your Company Letterhead"
              >
                <FileText className="w-3 h-3" />
                Official PDF (Letterhead Top)
              </a>
              <a
                href={`/api/cases/${c.id}/agreement/docx`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                title="Download exact Microsoft Word (.docx) legal agreement"
              >
                <FileText className="w-3 h-3" />
                Word (.docx)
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
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPdfPreviewUrl(`/api/contracts/${c.id}/pdf`)}
              className="text-xs font-bold text-[#FF5800] hover:underline inline-flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview Summary
            </button>
            <a
              href={`/api/contracts/${c.id}/pdf?download=1`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-[#121214] hover:text-[#FF5800] inline-flex items-center gap-1"
            >
              <FileText className="w-3.5 h-3.5" />
              Summary PDF
            </a>
          </div>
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

      {/* Client Multi-Page Top Bar (Simple 6-Tab Structure) */}
      {nearExpiryConfirmNeeded.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border border-amber-300 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start sm:items-center gap-2.5 text-xs">
            <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </span>
            <div>
              <div className="font-extrabold text-[#121214]">
                Lease Renewal Reminder (&lt; 4 Months Left): {nearExpiryConfirmNeeded.length} Store(s) Approaching Expiry
              </div>
              <div className="text-[11px] text-amber-900">
                {nearExpiryConfirmNeeded
                  .slice(0, 3)
                  .map((c) => `${c.propertyCode} (${c.daysToExpiry}d left)`)
                  .join(" • ")}{" "}
                — please confirm renewal initiation with Admin.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRenewalPopup(true)}
            className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-[11px] font-bold shrink-0 transition shadow-sm"
          >
            Confirm Renewal with Admin →
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-2xl p-1.5">
          {(
            [
              ["overview", "Overview & Charts"],
              ["sites", `My Sites (${cases.length})`],
              ["timeline", "Timeline & Status"],
              [
                "agreements",
                `Agreements & Billing (${pendingApprovalsList.length > 0
                  ? `${pendingApprovalsList.length} Action`
                  : metrics.agreementSentCount + bills.length
                })`,
              ],
              ["excel", "Upload Excel"],
              ["submit", "New Request"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${tab === id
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
              setToast("Exported portfolio summary Excel (.xlsx).");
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
            Summary PDF
          </button>
          <a
            href="/Rental_Portal_Client_User_Manual.pdf"
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-white hover:border-[#FF5800] border border-[#E5E7EB] text-[#121214] px-3 py-2 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
          >
            <FileText className="w-3.5 h-3.5 text-[#FF5800]" />
            User Manual
          </a>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#424242] bg-white border border-[#E5E7EB] rounded-xl px-3 py-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FF5800]" />
            <span>{user.email}</span>
          </div>
        </div>
      </div>

      {/* ==================== PAGE 1: MERGED STATUS CARD + BLACK CHALK ACTUAL SAVING CARD + SAVINGS MIX ==================== */}
      {tab === "overview" && (
        <div className="space-y-5">
          {/* ROW 1: MERGED STORE STATUS & LIVE DESK | BLACK CHALK ACTUAL NEGOTIATED SAVING | SAVINGS MIX */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            {/* LEFT: MERGED STORE STATUS BREAKDOWN + LIVE STATUS & APPROVALS */}
            <div className="xl:col-span-4 h-full rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_2px_10px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between gap-4 overflow-hidden portal-card-hover">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#121214]">
                    Store Status &amp; Live Approvals
                  </h3>
                  <p className="text-[11px] text-[#52525B] mt-0.5">
                    Click any stage to filter stores or view live updates
                  </p>
                </div>
                <span className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] px-2.5 py-1 text-[10.5px] font-bold text-[#121214] shrink-0">
                  {metrics.total} Stores
                </span>
              </div>

              <div className="flex items-center gap-3.5 min-w-0">
                {(() => {
                  const r = 42;
                  const c = 2 * Math.PI * r;
                  const tot = Math.max(1, metrics.total);
                  const apLen = (metrics.approved / tot) * c;
                  const discLen = (metrics.inDiscussion / tot) * c;
                  const rejLen = (metrics.rejected / tot) * c;
                  return (
                    <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                      <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                        <circle cx="55" cy="55" r={r} fill="none" stroke="#F4F5F7" strokeWidth="13" />
                        {metrics.approved > 0 && (
                          <circle
                            cx="55"
                            cy="55"
                            r={r}
                            fill="none"
                            stroke="#059669"
                            strokeWidth="13"
                            strokeDasharray={`${apLen} ${c}`}
                            strokeDashoffset={0}
                          />
                        )}
                        {metrics.inDiscussion > 0 && (
                          <circle
                            cx="55"
                            cy="55"
                            r={r}
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="13"
                            strokeDasharray={`${discLen} ${c}`}
                            strokeDashoffset={-apLen}
                          />
                        )}
                        {metrics.rejected > 0 && (
                          <circle
                            cx="55"
                            cy="55"
                            r={r}
                            fill="none"
                            stroke="#DC2626"
                            strokeWidth="13"
                            strokeDasharray={`${rejLen} ${c}`}
                            strokeDashoffset={-(apLen + discLen)}
                          />
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-base font-extrabold text-[#121214] tabular-nums leading-none">
                          {metrics.approved}/{metrics.total}
                        </span>
                        <span className="text-[9.5px] font-semibold text-[#52525B] mt-0.5">
                          Approved
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStageFilter("APPROVED");
                      onChangeTab("sites");
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-emerald-50 transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold text-[#121214]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#059669] shrink-0" />
                      Approved
                    </span>
                    <strong className="tabular-nums text-[#121214] whitespace-nowrap">
                      {metrics.approved}{" "}
                      <span className="text-[10px] font-medium text-gray-500">
                        ({metrics.total ? Math.round((metrics.approved / metrics.total) * 100) : 0}%)
                      </span>
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStageFilter("UNDER_DISCUSSION");
                      onChangeTab("sites");
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-amber-50 transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold text-[#121214]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shrink-0" />
                      Under Discussion
                    </span>
                    <strong className="tabular-nums text-[#121214] whitespace-nowrap">
                      {metrics.inDiscussion}{" "}
                      <span className="text-[10px] font-medium text-gray-500">
                        ({metrics.total ? Math.round((metrics.inDiscussion / metrics.total) * 100) : 0}%)
                      </span>
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStageFilter("REJECTED");
                      onChangeTab("sites");
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-red-50 transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold text-[#121214]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] shrink-0" />
                      Rejected
                    </span>
                    <strong className="tabular-nums text-[#121214] whitespace-nowrap">
                      {metrics.rejected}{" "}
                      <span className="text-[10px] font-medium text-gray-500">
                        ({metrics.total ? Math.round((metrics.rejected / metrics.total) * 100) : 0}%)
                      </span>
                    </strong>
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] border-l-[3px] border-l-[#FF5800] p-3 space-y-2">
                <div className="text-[11px] text-[#424242] line-clamp-2 leading-snug">
                  {metrics.latestAudit ? (
                    <>
                      <strong className="text-[#FF5800] font-mono">
                        {metrics.latestAudit.propertyCode}
                      </strong>{" "}
                      • {metrics.latestAudit.action.replace(/_/g, " ")}:{" "}
                      {metrics.latestAudit.detail}
                    </>
                  ) : (
                    "Submit or upload your sites — we start negotiation and update your tracker live."
                  )}
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    onClick={() => onChangeTab("timeline")}
                    className="text-[11px] font-bold text-[#FF5800] hover:underline inline-flex items-center gap-1"
                  >
                    Open Live Tracker
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTab(
                        pendingApprovalsList.length > 0 ? "agreements" : "sites"
                      )
                    }
                    className="text-[11px] font-bold text-[#121214] hover:text-[#FF5800]"
                  >
                    {pendingApprovalsList.length > 0
                      ? `Approve ${pendingApprovalsList.length} Draft(s) →`
                      : "All Sites →"}
                  </button>
                </div>
              </div>
            </div>

            {/* CENTER: CLASSIC GREEN CHALKBOARD CARD WITH HAND-DRAWN CHALK CIRCLE & SKETCHED CHALK FONT */}
            <div
              onClick={() => {
                setStageFilter("APPROVED");
                onChangeTab("sites");
              }}
              onMouseEnter={() => setChalkReplayKey((k) => k + 1)}
              className="xl:col-span-4 h-full rounded-2xl bg-gradient-to-br from-[#0F5D40] via-[#136E4B] to-[#0B4B33] text-white p-5 flex flex-col items-center justify-between shadow-lg border-2 border-[#1F845E]/70 cursor-pointer transition-all duration-200 hover:border-white/75 hover:shadow-xl group relative overflow-hidden"
            >
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.16),transparent_68%)]" />
              <div className="relative z-10 w-full flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-50">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#FEF08A]" />
                  Verified Savings
                </span>
                <span className="rounded-full bg-white/15 backdrop-blur-sm border border-white/25 px-2.5 py-0.5 text-[10px] text-white font-bold">
                  {metrics.approved} Approved Store(s)
                </span>
              </div>

              {/* Animated Hand-Drawn Chalk Circle SVG (No Dotted Circle) */}
              <div className="relative z-10 w-64 h-44 flex items-center justify-center my-1">
                <svg
                  key={`chalk-svg-${chalkReplayKey}`}
                  viewBox="0 0 280 190"
                  className="w-full h-full drop-shadow-[0_2px_10px_rgba(0,0,0,0.22)]"
                  aria-label="Actual Negotiated Saving Chalk Circle"
                >
                  <defs>
                    <filter id="chalkTexture" x="-10%" y="-10%" width="120%" height="120%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" result="noise" />
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" xChannelSelector="R" yChannelSelector="G" />
                    </filter>
                  </defs>
                  {/* Primary organic chalk brush draw-in */}
                  <path
                    d="M 136 22 C 208 18, 256 54, 252 98 C 248 144, 194 170, 128 168 C 58 166, 20 132, 24 88 C 28 48, 72 28, 108 26"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="7.5"
                    strokeLinecap="round"
                    strokeOpacity="0.96"
                    filter="url(#chalkTexture)"
                    className="animate-chalk-draw"
                  />
                  {/* Secondary fine chalk dusty overstroke */}
                  <path
                    d="M 148 25 C 216 24, 258 60, 248 104 C 239 144, 186 167, 122 164 C 60 161, 26 128, 30 92"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeOpacity="0.62"
                    filter="url(#chalkTexture)"
                    className="animate-chalk-draw-secondary"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                  <span className="chalk-board-script text-[16px] font-bold text-[#FEF08A] leading-tight">
                    Actual Negotiated Saving
                  </span>
                  <div className="text-[31px] sm:text-[34px] font-bold mt-1 leading-none">
                    <AnimatedSavingNumber
                      value={metrics.actualRemainingLeaseSaving}
                      replayKey={chalkReplayKey}
                      className="chalk-sketch-number"
                    />
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/95 mt-1.5">
                    Total Lease-Left Saved
                  </span>
                </div>
              </div>

              <div className="relative z-10 w-full pt-2.5 border-t border-white/20 flex items-center justify-between text-[11px] text-white">
                <span className="rounded-lg bg-white/15 backdrop-blur-sm px-2.5 py-1">
                  Monthly:{" "}
                  <strong className="text-white font-extrabold">
                    <AnimatedSavingNumber
                      value={metrics.actualMonthlySaving}
                      suffix="/mo"
                      replayKey={chalkReplayKey}
                    />
                  </strong>
                </span>
                <span className="rounded-lg bg-white text-emerald-900 px-2.5 py-1 font-extrabold group-hover:bg-[#FEF08A] group-hover:text-emerald-950 transition shadow-sm">
                  Avg {metrics.avgApprovedPct}% Cut →
                </span>
              </div>
            </div>

            {/* RIGHT: ACTUAL NEGOTIATED SAVINGS MIX */}
            <div className="xl:col-span-4">
              {(() => {
                const actualTotal = metrics.actualRemainingLeaseSaving;
                const centerFormatted =
                  actualTotal >= 10000000
                    ? `₹${(actualTotal / 10000000).toFixed(2).replace(/\.00$/, "")}Cr`
                    : `₹${actualTotal.toLocaleString("en-IN")}`;
                return (
                  <StageDonutChart
                    title="Actual Negotiated Savings Mix"
                    subtitle={`Actual ₹${metrics.actualRemainingLeaseSaving.toLocaleString("en-IN")} + Projected ₹${metrics.projectedRemainingLeaseSaving.toLocaleString("en-IN")}`}
                    badgeText="Lease-Left"
                    centerValue={centerFormatted}
                    centerLabel="Actual Saving"
                    segments={[
                      {
                        label: "Actual",
                        value: Math.max(0, metrics.actualRemainingLeaseSaving),
                        displayValue: `₹${metrics.actualRemainingLeaseSaving.toLocaleString("en-IN")}`,
                        color: "#FF5800",
                        onClick: () => {
                          setStageFilter("APPROVED");
                          onChangeTab("sites");
                        },
                      },
                      {
                        label: "Projected",
                        value: Math.max(0, metrics.projectedRemainingLeaseSaving),
                        displayValue: `₹${metrics.projectedRemainingLeaseSaving.toLocaleString("en-IN")}`,
                        color: "#FFAC80",
                        onClick: () => {
                          setStageFilter("UNDER_DISCUSSION");
                          onChangeTab("sites");
                        },
                      },
                      {
                        label: "Invoiced",
                        value: Math.max(0, metrics.totalBillingAmount),
                        displayValue: `₹${metrics.totalBillingAmount.toLocaleString("en-IN")}`,
                        color: "#121214",
                        onClick: () => onChangeTab("agreements"),
                      },
                    ]}
                  />
                );
              })()}
            </div>
          </div>

          {/* ROW 2: CHARTS — BEFORE VS REVISED RENT + MONTHLY SAVING TREND */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-7">
              <VerticalRentColumnChart
                title="Before Rent vs Revised / Target Rent (All Stores)"
                badgeText={`${cases.length} Stores`}
                items={metrics.rentComparisonItems}
                emptyText="Add a site or upload an Excel sheet to view rent comparison charts."
              />
            </div>

            <div className="xl:col-span-5">
              <SavingsTrendAreaChart
                title="Monthly Saving per Store (Actual & Projected)"
                badgeText={`${metrics.approved} Actual • ${metrics.underProgressCount} Projected`}
                points={metrics.savingsTrendPoints}
              />
            </div>
          </div>

          {/* ROW 3: CLEAN PORTFOLIO TABLE WITH LEASE TERM, EFFECTIVE MONTH & BILLING BASIS */}
          <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#121214]">
                  All Stores Summary ({cases.length})
                </h3>
                <p className="text-[11px] text-[#424242]">
                  Click any store to view its Zomato-style step tracker, lease tenure, negotiated rent month &amp; billing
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

            {cases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8F9FA] p-6 text-center space-y-2">
                <p className="text-xs text-[#424242]">
                  No stores submitted under {user.email} yet.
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
                  <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#424242]">
                    <tr>
                      <th className="py-2.5 px-3">Store ID &amp; Name</th>
                      <th className="py-2.5 px-3">Portal Date / Lease Term</th>
                      <th className="py-2.5 px-3">Track</th>
                      <th className="py-2.5 px-3">Existing → Revised</th>
                      <th className="py-2.5 px-3">Effective From / Lease-Left Save</th>
                      <th className="py-2.5 px-3">Billing (×6m + ₹1,800)</th>
                      <th className="py-2.5 px-3">Status &amp; Agreement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4F5F7]">
                    {cases.map((c) => {
                      const tTheme = getCaseTrackTheme(c.caseTrack);
                      const isApproved = c.stage === "APPROVED";
                      const isRejected = c.stage === "REJECTED";
                      const revised =
                        isApproved && c.agreedRent ? c.agreedRent : c.targetRent;
                      const saving = Math.max(0, c.currentRent - revised);
                      const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
                      const leaseLeftSave = isApproved
                        ? c.savings?.remainingLeaseSavings ?? saving * remMonths
                        : c.savings?.projectedRemainingLeaseSavings ?? saving * remMonths;
                      const effFrom =
                        c.revisedRentEffectiveDate ||
                        c.agreementEffectiveDate ||
                        (isApproved ? "Immediate" : "Upon Approval");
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
                              Given: <strong className="text-[#121214]">{formatDateIN(c.portalAssignedAt || c.createdAt)}</strong>
                            </div>
                            <div>
                              Lease: <strong className="text-[#121214]">{c.leaseTermMonths || 36} Months</strong>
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
                            <div className="text-[11px] font-bold text-[#FF5800]">
                              From: {isApproved ? effFrom : "Upon Approval"}
                            </div>
                            <div className="font-bold text-emerald-700">
                              ₹{saving.toLocaleString("en-IN")}/mo • {remMonths}m Left: ₹
                              {leaseLeftSave.toLocaleString("en-IN")}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] tabular-nums">
                            {isApproved ? (
                              <div>
                                <div className="font-bold text-[#121214]">
                                  ₹{(saving * 6).toLocaleString("en-IN")} + ₹1,800
                                </div>
                                {c.billId && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPdfPreviewUrl(`/api/bills/${c.billId}/pdf`);
                                      }}
                                      className="text-[10px] font-bold text-[#121214] hover:text-[#FF5800] underline"
                                    >
                                      Preview
                                    </button>
                                    <a
                                      href={`/api/bills/${c.billId}/pdf?download=1`}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="text-[10px] font-bold text-[#FF5800] hover:underline"
                                    >
                                      Tax Invoice PDF →
                                    </a>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400">
                                {isRejected ? "No Fee" : "After Agreement"}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 space-y-1">
                            <StatusBadge stage={c.stage} clientMode />
                            <AgreementStatusBadge status={c.agreementStatus} />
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
                      `Rent Negotiation (${cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION")
                        .length
                      })`,
                      "bg-[#FF5800] text-white border-[#FF5800]",
                    ],
                    [
                      "LEASE_RENEWAL",
                      `Lease Renewal (${cases.filter((c) => c.caseTrack === "LEASE_RENEWAL")
                        .length
                      })`,
                      "bg-[#2563EB] text-white border-[#2563EB]",
                    ],
                  ] as const
                ).map(([tKey, tLabel, activeClasses]) => (
                  <button
                    key={tKey}
                    onClick={() => setTrackFilter(tKey)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${trackFilter === tKey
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${stageFilter === key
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

      {/* ==================== PAGE 3: LIVE TIMELINE & STATUS UPDATES ==================== */}
      {tab === "timeline" && (
        <div className="space-y-4">
          <ClientStatusTimelineChart
            cases={cases}
            onSelectAgreement={(c) => setAgreementCase(c)}
          />
        </div>
      )}

      {/* ==================== PAGE 4: LEGAL AGREEMENTS & BILLING INVOICES ==================== */}
      {tab === "agreements" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-xl p-1">
              <button
                type="button"
                onClick={() => setAgSubTab("agreements")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${agSubTab === "agreements"
                  ? "bg-[#121214] text-white"
                  : "text-[#424242] hover:text-[#121214]"
                  }`}
              >
                Agreements &amp; Draft Approvals
              </button>
              <button
                type="button"
                onClick={() => setAgSubTab("billing")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${agSubTab === "billing"
                  ? "bg-[#FF5800] text-white"
                  : "text-[#424242] hover:text-[#121214]"
                  }`}
              >
                Billing &amp; Tax Invoices ({bills.length})
              </button>
            </div>
          </div>

          {agSubTab === "billing" ? (
            <AccountsBillsView
              bills={bills}
              cases={cases}
              onRefresh={onRefresh}
              readOnly
              role="CLIENT"
              settings={settings}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl bg-white border border-[#E5E7EB] p-4">
                  <div className="text-[10px] font-bold uppercase text-[#424242]">
                    Pending Your Draft Approval
                  </div>
                  <div className="text-2xl font-extrabold text-[#2563EB] mt-1 tabular-nums">
                    {pendingApprovalsList.length}
                  </div>
                </div>
                <div className="rounded-2xl bg-emerald-600 text-white p-4 shadow-sm">
                  <div className="text-[10px] font-bold uppercase text-emerald-100">
                    Executed &amp; Sent to You
                  </div>
                  <div className="text-2xl font-extrabold mt-1 tabular-nums">
                    {metrics.agreementSentCount}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FF5800] text-white p-4 shadow-sm">
                  <div className="text-[10px] font-bold uppercase text-white/85">
                    Blank-Letterhead Format
                  </div>
                  <div className="text-sm font-extrabold mt-1">
                    Print Directly on Company Letterhead
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7] overflow-hidden">
                {cases.filter(
                  (c) =>
                    c.stage === "APPROVED" ||
                    c.agreementStatus !== "NONE" ||
                    c.caseTrack === "LEASE_RENEWAL"
                ).length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#424242]">
                    No agreements yet. Once rent is approved, the Agreement Draft will appear here for your review &amp; approval.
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
                      const rev = c.agreedRent ?? c.currentRent;
                      const isPendingClient =
                        c.agreementStatus === "SENT_TO_CLIENT" ||
                        c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
                        c.agreementStatus === "REVISION_REQUESTED";
                      const isExec =
                        c.agreementStatus === "APPROVED_SENT" ||
                        c.agreementStatus === "EXECUTED";
                      const isSiteApproved =
                        c.stage === "APPROVED" ||
                        isExec ||
                        c.agreementStatus === "CLIENT_APPROVED";
                      return (
                        <div
                          key={c.id}
                          className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                            isSiteApproved
                              ? "bg-gradient-to-r from-emerald-50/90 via-emerald-50/35 to-white border-l-4 border-l-emerald-600 hover:from-emerald-100/70"
                              : "border-l-4 border-l-[#2563EB] hover:bg-[#F8FAFC]"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md ${
                                  isSiteApproved
                                    ? "bg-emerald-600 text-white"
                                    : "bg-[#EFF6FF] text-[#1D4ED8]"
                                }`}
                              >
                                {c.propertyCode}
                              </span>
                              {isSiteApproved && (
                                <span className="rounded-full bg-emerald-100 border border-emerald-300 text-emerald-800 px-2.5 py-0.5 text-[10px] font-extrabold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Approved Site
                                </span>
                              )}
                              <CaseTrackBadge track={c.caseTrack} />
                              <AgreementStatusBadge status={c.agreementStatus} />
                              <span className="rounded bg-[#F4F5F7] px-2 py-0.5 text-[10px] font-bold text-[#121214]">
                                {c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36}m Lease Left
                              </span>
                            </div>
                            <div className="text-sm font-extrabold text-[#121214]">
                              {c.clientName}
                            </div>
                            <div className="text-xs text-[#424242]">
                              Prior ₹{c.currentRent.toLocaleString("en-IN")} →{" "}
                              <strong className={isSiteApproved ? "text-emerald-700" : "text-[#121214]"}>
                                Revised ₹{rev.toLocaleString("en-IN")} ({c.approvedPercent ?? 0}% saved)
                              </strong>{" "}
                              • Negotiated Rent From:{" "}
                              <strong className="text-[#FF5800]">
                                {c.revisedRentEffectiveDate ||
                                  c.agreementEffectiveDate ||
                                  "Upon Approval"}
                              </strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isPendingClient ? (
                              <button
                                type="button"
                                onClick={() => setAgreementCase(c)}
                                className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" />
                                Review &amp; Approve Draft
                              </button>
                            ) : isExec ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setAgreementCase(c)}
                                  className="rounded-xl bg-[#121214] hover:bg-black text-white px-3.5 py-2 text-xs font-bold"
                                >
                                  View Agreement
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPdfPreviewUrl(`/api/cases/${c.id}/agreement/pdf`)}
                                  className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Preview PDF
                                </button>
                                <a
                                  href={`/api/cases/${c.id}/agreement/pdf?download=1`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  Official PDF
                                </a>
                                <a
                                  href={`/api/cases/${c.id}/agreement/docx`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  Word (.docx)
                                </a>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedDetailCase(c)}
                                className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] text-[#C2410C] px-3 py-1.5 text-xs font-bold"
                              >
                                {c.agreementStatus === "CLIENT_APPROVED"
                                  ? "Client Approved — Billing Ready"
                                  : "Drafting Upon Approval"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </>
          )}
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

      <PdfPreviewModal
        url={pdfPreviewUrl}
        title="PDF Document Preview"
        onClose={() => setPdfPreviewUrl(null)}
      />

      {showRenewalPopup && nearExpiryConfirmNeeded.length > 0 && (
        <PortalModal>
          <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-xl max-h-[86vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-amber-300 overflow-hidden">
              <div className="px-5 py-4 bg-gradient-to-r from-[#121214] to-amber-900 text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-amber-300 shrink-0" />
                  <div>
                    <h3 className="text-sm font-extrabold">
                      Lease Renewal Approaching (≤ 4 Months Left)
                    </h3>
                    <p className="text-[11px] text-white/80">
                      Confirm with Rental Portal Admin to start your renewal &amp; rent optimization in time.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSnoozeRenewalPopup}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 overflow-y-auto flex-1 min-h-0">
                {nearExpiryConfirmNeeded.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 text-xs">
                      <div className="font-extrabold text-[#121214] flex items-center gap-2">
                        <span className="font-mono text-amber-800">{c.propertyCode}</span>
                        <span>— {c.clientName}</span>
                      </div>
                      <div className="text-[11px] text-[#52525B]">
                        {c.city} • Expiry:{" "}
                        <strong className="text-red-700">
                          {c.leaseEndDate || "Approaching"}
                        </strong>{" "}
                        ({c.daysToExpiry} days left) • Rent:{" "}
                        <strong>₹{c.currentRent.toLocaleString("en-IN")}/mo</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={confirmingRenewalId === c.id}
                      onClick={() => void handleConfirmRenewalWithAdmin(c)}
                      className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold shrink-0 transition disabled:opacity-60 shadow-sm"
                    >
                      {confirmingRenewalId === c.id
                        ? "Notifying Admin..."
                        : "Confirm with Admin"}
                    </button>
                  </div>
                ))}
              </div>
              <div className="px-5 py-3 bg-[#FAFAFB] border-t border-[#E5E7EB] flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] text-gray-500">
                  Email &amp; portal reminders repeat automatically until confirmed.
                </span>
                <button
                  type="button"
                  onClick={handleSnoozeRenewalPopup}
                  className="px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-bold text-[#424242] hover:text-[#121214]"
                >
                  Remind Me Later
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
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
