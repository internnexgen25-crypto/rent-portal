"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  TrendingDown,
  Upload,
} from "lucide-react";
import {
  NegotiationCase,
  PortalTrackRecord,
  PublicUser,
} from "@/types/portal";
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
  SignalActionKpiCard,
  StageDonutChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import { AgreementDraftModal } from "./AgreementDraftModal";

export type ClientTab = "requests" | "submit";

interface ClientPortalViewProps {
  user: PublicUser;
  tab: ClientTab;
  onChangeTab: (tab: ClientTab) => void;
  cases: NegotiationCase[];
  portalTrackRecord?: PortalTrackRecord;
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
  portalTrackRecord,
  onRefresh,
}: ClientPortalViewProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [submitMode, setSubmitMode] = useState<"excel" | "single">("single");
  const [excelFileName, setExcelFileName] = useState("");
  const [excelPreview, setExcelPreview] = useState<ParsedExcelSiteRow[]>([]);
  const [excelSubmitting, setExcelSubmitting] = useState(false);

  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [trackFilter, setTrackFilter] = useState<string>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [agreementCase, setAgreementCase] = useState<NegotiationCase | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Government & Lease Standard Request Form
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
    const pending = cases.filter(
      (c) => c.stage === "NOT_ASSIGNED" || c.stage === "ASSIGNED"
    ).length;
    const inDiscussion = cases.filter(
      (c) => c.stage === "IN_DISCUSSION"
    ).length;
    const approved = cases.filter((c) => c.stage === "APPROVED").length;
    const rejected = cases.filter((c) => c.stage === "REJECTED").length;

    const totalCurrentRent = cases.reduce((s, c) => s + c.currentRent, 0);
    const targetPortfolioRent = cases.reduce((s, c) => s + c.targetRent, 0);
    const afterNegotiatedRent = cases.reduce(
      (s, c) => s + (c.stage === "APPROVED" && c.agreedRent ? c.agreedRent : c.currentRent),
      0
    );
    const monthlySaved = cases
      .filter((c) => c.stage === "APPROVED" && c.agreedRent)
      .reduce(
        (s, c) => s + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
        0
      );
    const completionPct = total > 0 ? Math.round((approved / total) * 100) : 0;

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

    return {
      total,
      pending,
      inDiscussion,
      approved,
      rejected,
      completionPct,
      totalCurrentRent,
      targetPortfolioRent,
      afterNegotiatedRent,
      monthlySaved,
      annualSaved: monthlySaved * 12,
      rentComparisonItems,
    };
  }, [cases]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      const matchesStage =
        stageFilter === "ALL" ||
        (stageFilter === "PENDING"
          ? c.stage === "NOT_ASSIGNED" || c.stage === "ASSIGNED"
          : c.stage === stageFilter);
      const matchesTrack = trackFilter === "ALL" || c.caseTrack === trackFilter;
      return matchesStage && matchesTrack;
    });
  }, [cases, stageFilter, trackFilter]);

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
      onChangeTab("requests");
      setToast("Rent reduction request submitted successfully.");
      setTimeout(() => setToast(null), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 rounded-xl bg-[#18181B] text-white px-4 py-3 shadow-lg flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[#F15A24] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Clean Matte Client Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#E5E7EB] p-1 self-start gap-1">
          <button
            onClick={() => onChangeTab("requests")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === "requests"
                ? "bg-[#FF5800] text-white"
                : "text-[#424242] hover:text-[#121214]"
            }`}
          >
            My Sites &amp; Progress ({cases.length})
          </button>
          <button
            onClick={() => {
              setSubmitMode("single");
              onChangeTab("submit");
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
              tab === "submit" && submitMode === "single"
                ? "bg-[#FF5800] text-white"
                : "text-[#424242] hover:text-[#121214]"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            New Site Request
          </button>
          <button
            onClick={() => {
              setSubmitMode("excel");
              onChangeTab("submit");
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
              tab === "submit" && submitMode === "excel"
                ? "bg-[#FF5800] text-white"
                : "text-[#424242] hover:text-[#121214]"
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Upload Excel
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#52525B] bg-white border border-[#E5E7EB] rounded-xl px-3 py-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#F15A24]" />
          <span>Confidential Client Desk • Direct Portal Tracking</span>
        </div>
      </div>

      {/* ==================== TAB 1: CLIENT REQUESTS & DASHBOARD ==================== */}
      {tab === "requests" && (
        <div className="space-y-4">
          {/* PORTAL VERIFIED PAST TRACK RECORD & SAVINGS HERO */}
          {portalTrackRecord && portalTrackRecord.totalSitesManaged > 0 && (
            <div
              className={`rounded-2xl overflow-hidden border ${
                cases.length === 0
                  ? "bg-[#121214] text-white border-[#121214] shadow-lg"
                  : "bg-white text-[#121214] border-[#E5E7EB]"
              }`}
            >
              <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1.5 max-w-xl">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5800] text-white px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                    <TrendingDown className="w-3 h-3" />
                    Rental Portal Verified Past Track Record
                  </div>
                  <h2
                    className={`text-lg sm:text-xl font-extrabold tracking-tight ${
                      cases.length === 0 ? "text-white" : "text-[#121214]"
                    }`}
                  >
                    {cases.length === 0
                      ? `Real Rent Reductions Delivered Before You Start`
                      : `Platform Benchmark: Avg ${portalTrackRecord.avgReductionPct}% Rent Reduction Achieved`}
                  </h2>
                  <p
                    className={`text-xs leading-relaxed ${
                      cases.length === 0 ? "text-white/75" : "text-[#424242]"
                    }`}
                  >
                    {cases.length === 0
                      ? "Anonymized performance across closed commercial negotiations and lease renewals on Rental Portal. Submit a store or upload your Excel list to start saving."
                      : `Your portfolio runs alongside ${portalTrackRecord.totalSitesManaged} managed commercial stores across India with full statutory addendum & renewal support.`}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
                  <div
                    className={`rounded-xl p-3 ${
                      cases.length === 0
                        ? "bg-white/10 border border-white/10"
                        : "bg-[#FFF3ED] border border-[#FFAC80]"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase ${
                        cases.length === 0 ? "text-[#FFAC80]" : "text-[#C2410C]"
                      }`}
                    >
                      Annual Savings
                    </div>
                    <div
                      className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${
                        cases.length === 0 ? "text-white" : "text-[#121214]"
                      }`}
                    >
                      ₹{portalTrackRecord.totalAnnualSaved.toLocaleString("en-IN")}
                    </div>
                    <div
                      className={`text-[10px] ${
                        cases.length === 0 ? "text-white/70" : "text-[#424242]"
                      }`}
                    >
                      ₹{portalTrackRecord.totalMonthlySaved.toLocaleString("en-IN")}/mo saved
                    </div>
                  </div>

                  <div
                    className={`rounded-xl p-3 ${
                      cases.length === 0
                        ? "bg-white/10 border border-white/10"
                        : "bg-[#F8F9FA] border border-[#E5E7EB]"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase ${
                        cases.length === 0 ? "text-[#FFAC80]" : "text-[#424242]"
                      }`}
                    >
                      Avg Reduction
                    </div>
                    <div
                      className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${
                        cases.length === 0 ? "text-white" : "text-[#FF5800]"
                      }`}
                    >
                      {portalTrackRecord.avgReductionPct}%
                    </div>
                    <div
                      className={`text-[10px] ${
                        cases.length === 0 ? "text-white/70" : "text-[#424242]"
                      }`}
                    >
                      Peak {portalTrackRecord.bestReductionPct}% cut
                    </div>
                  </div>

                  <div
                    className={`rounded-xl p-3 ${
                      cases.length === 0
                        ? "bg-white/10 border border-white/10"
                        : "bg-[#F8F9FA] border border-[#E5E7EB]"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase ${
                        cases.length === 0 ? "text-[#FFAC80]" : "text-[#424242]"
                      }`}
                    >
                      Deals Closed
                    </div>
                    <div
                      className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${
                        cases.length === 0 ? "text-white" : "text-[#121214]"
                      }`}
                    >
                      {portalTrackRecord.totalApprovedDeals}
                    </div>
                    <div
                      className={`text-[10px] ${
                        cases.length === 0 ? "text-white/70" : "text-[#424242]"
                      }`}
                    >
                      of {portalTrackRecord.totalSitesManaged} active sites
                    </div>
                  </div>

                  {cases.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitMode("excel");
                        onChangeTab("submit");
                      }}
                      className="rounded-xl p-3 bg-[#FF5800] hover:bg-[#E04E00] text-white text-left flex flex-col justify-between transition"
                    >
                      <span className="text-[10px] font-bold uppercase text-white/85">
                        Get Started
                      </span>
                      <span className="text-xs font-extrabold leading-tight">
                        Upload Excel or Add Site →
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-xl p-3 bg-[#F8F9FA] border border-[#E5E7EB]">
                      <div className="text-[10px] font-bold uppercase text-[#424242]">
                        Best Cut Seen
                      </div>
                      <div className="text-base sm:text-lg font-extrabold text-[#121214] tabular-nums mt-0.5">
                        {portalTrackRecord.bestReductionPct}%
                      </div>
                      <div className="text-[10px] text-[#424242]">
                        Addendum &amp; Deed ready
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ROW 1: 3 MINI-RING WHITE CARDS + 1 SIGNAL ORANGE CTA CARD */}
          {cases.length === 0 && portalTrackRecord && portalTrackRecord.totalSitesManaged > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              <MiniRingKpiCard
                metric={`${portalTrackRecord.totalApprovedDeals}/${portalTrackRecord.totalSitesManaged}`}
                title="Past Deals"
                subtitle={`${Math.round(
                  (portalTrackRecord.totalApprovedDeals /
                    Math.max(1, portalTrackRecord.totalSitesManaged)) *
                    100
                )}% approved`}
                ringValue={`${portalTrackRecord.totalApprovedDeals}`}
                ringPercent={Math.round(
                  (portalTrackRecord.totalApprovedDeals /
                    Math.max(1, portalTrackRecord.totalSitesManaged)) *
                    100
                )}
                ringColor="#FF5800"
                ringTrackColor="#FFAC80"
                legends={[
                  { label: `APPROVED (${portalTrackRecord.totalApprovedDeals})`, color: "#FF5800" },
                  {
                    label: `MANAGED (${portalTrackRecord.totalSitesManaged})`,
                    color: "#121214",
                  },
                ]}
                onAddClick={() => onChangeTab("submit")}
              />

              <MiniRingKpiCard
                metric={`${portalTrackRecord.avgReductionPct}%`}
                title="Avg Cut"
                subtitle={`Up to ${portalTrackRecord.bestReductionPct}% peak`}
                ringValue={`${Math.round(portalTrackRecord.avgReductionPct)}%`}
                ringPercent={Math.min(100, Math.round(portalTrackRecord.avgReductionPct * 3))}
                ringColor="#121214"
                ringTrackColor="#FFAC80"
                legends={[
                  {
                    label: `AVG CUT (${portalTrackRecord.avgReductionPct}%)`,
                    color: "#121214",
                  },
                  {
                    label: `PEAK CUT (${portalTrackRecord.bestReductionPct}%)`,
                    color: "#FF5800",
                  },
                ]}
              />

              <MiniRingKpiCard
                metric={`₹${portalTrackRecord.totalMonthlySaved.toLocaleString("en-IN")}`}
                title="Past Saved / mo"
                subtitle={`₹${portalTrackRecord.totalAnnualSaved.toLocaleString("en-IN")}/yr`}
                ringValue={`${portalTrackRecord.recentBenchmarks.length}`}
                ringPercent={100}
                segments={[
                  { value: portalTrackRecord.totalApprovedDeals, color: "#FF5800" },
                  {
                    value: Math.max(
                      1,
                      portalTrackRecord.totalSitesManaged -
                        portalTrackRecord.totalApprovedDeals
                    ),
                    color: "#121214",
                  },
                ]}
                legends={[
                  { label: "RENT REDUCTIONS", color: "#FF5800" },
                  { label: "ACTIVE PIPELINE", color: "#121214" },
                ]}
              />

              <SignalActionKpiCard
                eyebrow={`Signed in as ${user.email} (0 sites). Upload Excel or add your first store.`}
                amount="0"
                unit="My Sites"
                ctaLabel="Add Store"
                onClick={() => onChangeTab("submit")}
                tone="orange"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              <MiniRingKpiCard
                metric={`${metrics.approved}/${metrics.total}`}
                title="Sites Done"
                subtitle={`${metrics.completionPct}% complete`}
                ringValue={`${metrics.completionPct}%`}
                ringPercent={metrics.completionPct}
                ringColor="#FF5800"
                ringTrackColor="#FFAC80"
                legends={[
                  { label: `IN DISCUSSION (${metrics.inDiscussion})`, color: "#FF5800" },
                  { label: `PENDING (${metrics.pending})`, color: "#121214" },
                ]}
                onAddClick={() => onChangeTab("submit")}
              />

              <MiniRingKpiCard
                metric={`₹${Math.round(metrics.totalCurrentRent / 1000).toLocaleString("en-IN")}k`}
                title="Before Rent"
                subtitle="/mo submitted"
                ringValue={String(metrics.total)}
                ringPercent={
                  metrics.totalCurrentRent > 0
                    ? Math.round(
                        ((metrics.totalCurrentRent - metrics.monthlySaved) /
                          metrics.totalCurrentRent) *
                          100
                      )
                    : 100
                }
                ringColor="#121214"
                ringTrackColor="#FFAC80"
                legends={[
                  {
                    label: `BEFORE (₹${metrics.totalCurrentRent.toLocaleString("en-IN")})`,
                    color: "#121214",
                  },
                  {
                    label: `TARGET (₹${metrics.targetPortfolioRent.toLocaleString("en-IN")})`,
                    color: "#FFAC80",
                  },
                ]}
              />

              <MiniRingKpiCard
                metric={`₹${metrics.monthlySaved.toLocaleString("en-IN")}`}
                title="Saved / mo"
                subtitle={`₹${metrics.annualSaved.toLocaleString("en-IN")}/yr`}
                ringValue={`${metrics.approved}`}
                ringPercent={100}
                segments={[
                  { value: metrics.approved, color: "#FF5800" },
                  { value: metrics.inDiscussion, color: "#FFAC80" },
                  { value: Math.max(1, metrics.pending), color: "#121214" },
                ]}
                legends={[
                  { label: `APPROVED (${metrics.approved})`, color: "#FF5800" },
                  { label: `IN DISCUSSION (${metrics.inDiscussion})`, color: "#FFAC80" },
                ]}
              />

              <SignalActionKpiCard
                eyebrow="Submit a new store or check executed agreements & addendums."
                amount={`₹${metrics.afterNegotiatedRent.toLocaleString("en-IN")}`}
                unit="/mo net"
                ctaLabel="New Site"
                onClick={() => onChangeTab("submit")}
                tone="orange"
              />
            </div>
          )}

          {/* ROW 2: VERTICAL RENT COMPARISON COLUMNS + SAVINGS TRAJECTORY */}
          {(() => {
            const useBenchmarks =
              cases.length === 0 &&
              (portalTrackRecord?.recentBenchmarks?.length ?? 0) > 0;
            const benchItems = (portalTrackRecord?.recentBenchmarks || []).map(
              (b, idx) => ({
                id: b.id,
                code: b.region.split(",")[0]?.trim() || `SITE-${idx + 1}`,
                label: `${b.region} (${b.category})`,
                beforeRent: b.beforeRent,
                afterRent: b.afterRent,
                isApproved: true,
              })
            );
            const benchPoints = (portalTrackRecord?.recentBenchmarks || []).map(
              (b) => ({
                label: b.region.split(",")[0]?.trim().slice(0, 8) || "Site",
                value: b.monthlySaved,
                formatted: `₹${b.monthlySaved.toLocaleString("en-IN")}/mo (${b.reductionPct}%)`,
              })
            );
            const myPoints = cases.slice(0, 12).map((c) => {
              const eff = c.agreedRent ?? c.targetRent;
              const saved = Math.max(0, c.currentRent - eff);
              return {
                label: c.propertyCode.slice(-5),
                value: saved,
                formatted: `₹${saved.toLocaleString("en-IN")}`,
              };
            });

            return (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                <div className="xl:col-span-7">
                  <VerticalRentColumnChart
                    title={
                      useBenchmarks
                        ? "Verified Past Deal Benchmarks (Before vs Approved Rent)"
                        : "Before Rent vs After / Target Rent (My Sites)"
                    }
                    badgeText={
                      useBenchmarks
                        ? `${benchItems.length} Past Deals (Anonymized)`
                        : `${cases.length} Submitted Sites`
                    }
                    items={useBenchmarks ? benchItems : metrics.rentComparisonItems}
                    emptyText="Submit your first commercial site to view rent savings columns."
                  />
                </div>

                <div className="xl:col-span-5">
                  <SavingsTrendAreaChart
                    title={
                      useBenchmarks
                        ? "Past Approved Monthly Savings Curve"
                        : "Potential & Secured Savings Curve"
                    }
                    badgeText={
                      useBenchmarks
                        ? `Avg ${portalTrackRecord?.avgReductionPct ?? 0}% Cut`
                        : `${metrics.approved}/${metrics.total} Done`
                    }
                    points={useBenchmarks ? benchPoints : myPoints}
                  />
                </div>
              </div>
            );
          })()}

          {/* Anonymized Past Deals Strip when new client has 0 submitted sites */}
          {cases.length === 0 &&
            (portalTrackRecord?.recentBenchmarks?.length ?? 0) > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {portalTrackRecord!.recentBenchmarks.slice(0, 3).map((b) => {
                  const tTheme = getCaseTrackTheme(b.track);
                  return (
                    <div
                      key={b.id}
                      className={`rounded-xl bg-white border border-[#E5E7EB] ${tTheme.borderClass} p-4 flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FF5800]">
                            Past Benchmark
                          </span>
                          <CaseTrackBadge track={b.track} />
                        </div>
                        <div className="text-sm font-extrabold text-[#121214] truncate mt-1">
                          {b.region}
                        </div>
                        <div className="text-[11px] text-[#424242]">
                          {b.category} • Prior ₹
                          {b.beforeRent.toLocaleString("en-IN")} → ₹
                          {b.afterRent.toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          -{b.reductionPct}%
                        </div>
                        <div className="text-[10.5px] font-bold text-[#121214] tabular-nums">
                          ₹{b.monthlySaved.toLocaleString("en-IN")}/mo
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          {/* ROW 2B: LIVE CLIENT TIME GRAPH & STATUS MILESTONE PROGRESSION */}
          <ClientStatusTimelineChart
            cases={cases}
            onSelectAgreement={(c) => setAgreementCase(c)}
          />

          {/* ROW 3: TWO EQUAL DONUT CHARTS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <StageDonutChart
              title={
                cases.length === 0 && portalTrackRecord
                  ? "Portal Deal Track Record (All Managed Sites)"
                  : "My Sites Completion & Stage Mix"
              }
              subtitle={
                cases.length === 0 && portalTrackRecord
                  ? "Live deal outcomes across Rental Portal"
                  : "Click any segment to filter your site list"
              }
              badgeText={cases.length === 0 ? "Verified History" : "Live Progress"}
              centerValue={
                cases.length === 0 && portalTrackRecord
                  ? `${portalTrackRecord.totalApprovedDeals}/${portalTrackRecord.totalSitesManaged}`
                  : `${metrics.approved}/${metrics.total}`
              }
              centerLabel={cases.length === 0 ? "Deals Approved" : "Sites Done"}
              segments={
                cases.length === 0 && portalTrackRecord
                  ? [
                      {
                        label: "Deals Approved",
                        value: portalTrackRecord.totalApprovedDeals,
                        color: "#FF5800",
                      },
                      {
                        label: "Active / In Progress",
                        value: Math.max(
                          0,
                          portalTrackRecord.totalSitesManaged -
                            portalTrackRecord.totalApprovedDeals
                        ),
                        color: "#121214",
                      },
                    ]
                  : [
                      {
                        label: "Done (Approved)",
                        value: metrics.approved,
                        color: "#121214",
                        onClick: () => setStageFilter("APPROVED"),
                      },
                      {
                        label: "In Discussion",
                        value: metrics.inDiscussion,
                        color: "#FF5800",
                        onClick: () => setStageFilter("IN_DISCUSSION"),
                      },
                      {
                        label: "Pending Review",
                        value: metrics.pending,
                        color: "#FFAC80",
                        onClick: () => setStageFilter("PENDING"),
                      },
                      {
                        label: "Rejected",
                        value: metrics.rejected,
                        color: "#424242",
                        onClick: () => setStageFilter("REJECTED"),
                      },
                    ]
              }
            />

            <StageDonutChart
              title={
                cases.length === 0 && portalTrackRecord
                  ? "Past Benchmark Savings Impact"
                  : "Portfolio Rent vs Savings Ratio"
              }
              subtitle="Monthly & annual cost impact"
              badgeText="Financial View"
              centerValue={
                cases.length === 0 && portalTrackRecord
                  ? `₹${Math.round(portalTrackRecord.totalMonthlySaved / 1000)}k`
                  : `₹${Math.round(metrics.monthlySaved / 1000)}k`
              }
              centerLabel="Saved / mo"
              segments={
                cases.length === 0 && portalTrackRecord
                  ? [
                      {
                        label: "Verified Monthly Savings",
                        value: Math.max(1, portalTrackRecord.totalMonthlySaved),
                        displayValue: `₹${portalTrackRecord.totalMonthlySaved.toLocaleString("en-IN")}`,
                        color: "#FF5800",
                      },
                      {
                        label: "Benchmark Revised Rent",
                        value: Math.max(
                          1,
                          portalTrackRecord.recentBenchmarks.reduce(
                            (s, b) => s + b.afterRent,
                            0
                          )
                        ),
                        displayValue: `₹${portalTrackRecord.recentBenchmarks
                          .reduce((s, b) => s + b.afterRent, 0)
                          .toLocaleString("en-IN")}`,
                        color: "#121214",
                      },
                    ]
                  : [
                      {
                        label: "Monthly Savings Secured",
                        value: Math.max(1, metrics.monthlySaved),
                        displayValue: `₹${metrics.monthlySaved.toLocaleString("en-IN")}`,
                        color: "#FF5800",
                      },
                      {
                        label: "Current Monthly Obligation",
                        value: Math.max(1, metrics.afterNegotiatedRent),
                        displayValue: `₹${metrics.afterNegotiatedRent.toLocaleString("en-IN")}`,
                        color: "#FFAC80",
                      },
                      {
                        label: "Target Monthly Obligation",
                        value: Math.max(1, metrics.targetPortfolioRent),
                        displayValue: `₹${metrics.targetPortfolioRent.toLocaleString("en-IN")}`,
                        color: "#121214",
                      },
                    ]
              }
            />
          </div>

          {/* Stage & Auto-Track Filter Chips */}
          <div className="rounded-2xl bg-white border border-[#D1D5DB] p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["ALL", `All Sites (${cases.length})`],
                  ["PENDING", `Pending / Review (${metrics.pending})`],
                  ["IN_DISCUSSION", `In Discussion (${metrics.inDiscussion})`],
                  ["APPROVED", `Approved (${metrics.approved})`],
                  ["REJECTED", `Rejected (${metrics.rejected})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setStageFilter(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    stageFilter === key
                      ? "bg-[#18181B] text-white border-[#18181B]"
                      : "bg-[#F3F4F6] text-[#52525B] border-transparent hover:text-[#18181B]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  ["ALL", `All Tracks (${cases.length})`, "bg-[#121214] text-white border-[#121214]"],
                  [
                    "RENT_NEGOTIATION",
                    `Rent Negotiation (${cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION").length})`,
                    "bg-[#FF5800] text-white border-[#FF5800]",
                  ],
                  [
                    "LEASE_RENEWAL",
                    `Lease Renewal (${cases.filter((c) => c.caseTrack === "LEASE_RENEWAL").length})`,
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

          {(stageFilter !== "ALL" || trackFilter !== "ALL") && (
            <div className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#121214]">
                Showing <strong>{filteredCases.length}</strong> of{" "}
                <strong>{cases.length}</strong> total sites (filter active).
              </span>
              <button
                type="button"
                onClick={() => {
                  setStageFilter("ALL");
                  setTrackFilter("ALL");
                }}
                className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1 text-[11px] font-bold"
              >
                Show All {cases.length} Sites
              </button>
            </div>
          )}

          {/* Site Cards List */}
          {filteredCases.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFF3EE] text-[#F15A24] flex items-center justify-center mx-auto">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#18181B]">
                No Rent Reduction Requests Yet
              </h3>
              <p className="text-xs text-[#52525B] max-w-md mx-auto">
                Submit your first store or commercial site along with government
                lease details and existing rent to start the rent reduction process.
              </p>
              <button
                onClick={() => onChangeTab("submit")}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Submit First Site
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCases.map((c) => {
                const progressPct =
                  c.stage === "APPROVED" || c.stage === "REJECTED"
                    ? 100
                    : c.stage === "IN_DISCUSSION"
                    ? 65
                    : c.stage === "ASSIGNED"
                    ? 35
                    : 15;
                const isExpanded = expandedId === c.id;
                const trackTheme = getCaseTrackTheme(c.caseTrack);
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl bg-white border border-[#E5E7EB] ${trackTheme.borderClass} p-5 space-y-4`}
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
                          <StatusBadge stage={c.stage} />
                          <CaseTrackBadge
                            track={c.caseTrack}
                            daysToExpiry={c.daysToExpiry}
                          />
                          <AgreementStatusBadge status={c.agreementStatus} />
                          <span className="text-[11px] font-medium text-[#52525B]">
                            {c.premisesType}
                            {c.carpetAreaSqFt ? ` • ${c.carpetAreaSqFt} sq.ft.` : ""}
                          </span>
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#424242] mt-1.5">
                          Process Path:{" "}
                          <span style={{ color: trackTheme.hex }}>
                            {trackTheme.flowHint}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[#18181B] mt-2">
                          {c.clientName}
                        </h3>
                        <p className="text-xs text-[#52525B] mt-0.5 flex items-start gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#F15A24] shrink-0 mt-0.5" />
                          <span>
                            {c.propertyAddress}
                            {c.city ? `, ${c.city}` : ""}
                            {c.state ? `, ${c.state}` : ""}
                            {c.pincode ? ` - ${c.pincode}` : ""}
                          </span>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-medium text-[#52525B]">
                          Existing Rent
                        </div>
                        <div className="text-base font-extrabold text-[#18181B] tabular-nums">
                          ₹{c.currentRent.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[11px] font-semibold text-[#F15A24] tabular-nums">
                          Target: ₹{c.targetRent.toLocaleString("en-IN")}
                        </div>
                      </div>
                    </div>

                    {/* Progress bar + Approved rent */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#52525B]">
                          Desk Status: {c.assignedNegotiator}
                        </span>
                        {c.agreedRent ? (
                          <span className="font-bold text-emerald-700">
                            {c.stage === "APPROVED" ? "Approved" : "Current"}: ₹
                            {c.agreedRent.toLocaleString("en-IN")}/mo (
                            {c.approvedPercent ?? 0}% cut)
                          </span>
                        ) : (
                          <span className="font-semibold text-[#52525B]">
                            {progressPct}%
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                        <div
                          style={{ width: `${progressPct}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            c.stage === "APPROVED"
                              ? "bg-emerald-600"
                              : c.stage === "REJECTED"
                              ? "bg-red-500"
                              : "bg-[#F15A24]"
                          }`}
                        />
                      </div>
                    </div>

                    {/* Government & Lease Summary Chips */}
                    <div className="rounded-xl bg-[#F8F9FB] border border-[#E5E7EB] p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-gray-500 block">Landlord</span>
                        <span className="font-semibold text-[#18181B]">
                          {c.landlordName || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Agreement Reg No</span>
                        <span className="font-mono font-semibold text-[#18181B]">
                          {c.agreementRegNo || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Live / Deposit</span>
                        <span className="font-semibold text-[#18181B]">
                          {c.liveDate || "—"}
                          {c.securityDeposit
                            ? ` • ₹${c.securityDeposit.toLocaleString("en-IN")}`
                            : ""}
                        </span>
                      </div>
                    </div>

                    {c.agreementStatus === "APPROVED_SENT" && (
                      <div className="rounded-xl bg-[#18181B] text-white p-3.5 flex flex-wrap items-center justify-between gap-3">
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
                            Official PDF (Letterhead Ready)
                          </a>
                        </div>
                      </div>
                    )}

                    {c.description && (
                      <div className="text-xs text-[#52525B] bg-[#F3F4F6] rounded-xl px-3 py-2">
                        <strong className="text-[#18181B]">Latest Note:</strong>{" "}
                        {c.description}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-[#E5E7EB]">
                      <button
                        onClick={() =>
                          setExpandedId(isExpanded ? null : c.id)
                        }
                        className="text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
                      >
                        {isExpanded
                          ? "Hide Timeline"
                          : `View Timeline (${c.auditTrail.length})`}
                      </button>
                      <a
                        href={`/api/contracts/${c.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-[#F15A24] hover:underline inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Summary PDF
                      </a>
                    </div>

                    {isExpanded && (
                      <div className="rounded-xl border border-[#E5E7EB] divide-y divide-[#E5E7EB] bg-[#F8F9FB] text-xs">
                        {c.auditTrail.map((a) => (
                          <div
                            key={a.id}
                            className="p-2.5 flex items-start justify-between gap-2"
                          >
                            <div>
                              <span className="font-bold text-[#F15A24]">
                                {a.action.replace(/_/g, " ")}
                              </span>{" "}
                              <span className="text-[#52525B]">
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
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: SUBMIT SITE (SINGLE FORM OR EXCEL BULK UPLOAD) ==================== */}
      {tab === "submit" && (
        <div className="space-y-5 max-w-4xl">
          {/* Submission Mode Switcher Bar */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF5800]">
                Client Submission • {user.name}
              </div>
              <h2 className="text-base font-extrabold text-[#121214] mt-0.5">
                Submit Commercial Site(s) for Negotiation or Renewal
              </h2>
            </div>

            <div className="inline-flex rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] p-1">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSubmitMode("single");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  submitMode === "single"
                    ? "bg-[#121214] text-white"
                    : "text-[#424242] hover:text-[#121214]"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Single Site Form
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSubmitMode("excel");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  submitMode === "excel"
                    ? "bg-[#FF5800] text-white"
                    : "text-[#424242] hover:text-[#FF5800]"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Upload Excel Sheet (.XLSX / .CSV)
              </button>
            </div>
          </div>

          {submitMode === "excel" ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6 sm:p-7 space-y-5">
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
                  <h3 className="text-base font-extrabold text-[#121214]">
                    Bulk Site Upload via Excel (.XLSX / .XLS / .CSV)
                  </h3>
                  <p className="text-xs text-[#424242] mt-0.5">
                    Upload multiple stores at once. Sites within 180 days of
                    expiry are auto-tagged{" "}
                    <strong className="text-[#2563EB]">Lease Renewal</strong>;
                    active leases are auto-tagged{" "}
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
                  className="w-full rounded-2xl border-2 border-dashed border-[#E5E7EB] hover:border-[#FF5800] bg-[#F8F9FA] p-10 text-center space-y-2.5 transition group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#FFF3ED] text-[#FF5800] flex items-center justify-center mx-auto group-hover:scale-105 transition">
                    <FileSpreadsheet className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-extrabold text-[#121214]">
                    Click to Upload Your Sites Excel Sheet
                  </div>
                  <p className="text-xs text-[#424242] max-w-md mx-auto">
                    Supports Store ID, Store Name, Address, City, State, PIN,
                    Landlord Name &amp; Contact, Existing Rent, Target Rent,
                    Live Date, and Lease End Date.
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
                          onChangeTab("requests");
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
          ) : (
        <form
          onSubmit={handleSubmitSite}
          className="rounded-2xl bg-white border border-[#E5E7EB] p-6 sm:p-7 space-y-6"
        >
          <div className="border-b border-[#E5E7EB] pb-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
              Client Submission • {user.name}
            </div>
            <h2 className="text-lg font-extrabold text-[#18181B] mt-0.5">
              Submit Store / Site for Rent Reduction
            </h2>
            <p className="text-xs text-[#52525B] mt-1">
              Enter property, government lease registration, and existing rent
              details. Your identity stays private from external negotiators.
            </p>
          </div>

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          {/* Section 1: Store & Premises Classification */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
              1. Store / Premises Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Store / Site ID
                </label>
                <input
                  value={propertyCode}
                  onChange={(e) => setPropertyCode(e.target.value)}
                  placeholder="Auto e.g. SITE-101"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#52525B] mb-1">
                  Store / Premises Name *
                </label>
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Andheri Flagship Retail Outlet"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-semibold text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Property Category
                </label>
                <select
                  value={premisesType}
                  onChange={(e) => setPremisesType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-semibold text-[#18181B] focus:outline-none"
                >
                  {PREMISES_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Carpet Area (Sq. Ft.)
                </label>
                <input
                  type="number"
                  min="0"
                  value={carpetAreaSqFt}
                  onChange={(e) => setCarpetAreaSqFt(e.target.value)}
                  placeholder="e.g. 1450"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Site Contact Number
                </label>
                <input
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  placeholder="+91 22 4000 0000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Registered Premises Address (Govt Standard) */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
              2. Registered Premises Address (Government Format)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Locality / Short Address *
                </label>
                <input
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Andheri East"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#52525B] mb-1">
                  Complete Registered Address (Plot / Building / Street) *
                </label>
                <input
                  required
                  value={propertyAddress}
                  onChange={(e) => setPropertyAddress(e.target.value)}
                  placeholder="Shop 4 & 5, Ground Floor, Commercial Plaza, Saki Vihar Road"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  City / District *
                </label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Mumbai"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  State / UT *
                </label>
                <select
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  PIN Code *
                </label>
                <input
                  required
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="400072"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Municipal Ward / Zone
                </label>
                <input
                  value={wardZone}
                  onChange={(e) => setWardZone(e.target.value)}
                  placeholder="e.g. K/East Ward"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Lessor & Govt Lease Registration */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
              3. Landlord / Lessor & Agreement Registration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Landlord / Lessor Name *
                </label>
                <input
                  required
                  value={landlordName}
                  onChange={(e) => setLandlordName(e.target.value)}
                  placeholder="Legal Owner Name"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Landlord Contact No *
                </label>
                <input
                  required
                  value={landlordPhone}
                  onChange={(e) => setLandlordPhone(e.target.value)}
                  placeholder="+91 98201 00000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Leave & License / Reg. No.
                </label>
                <input
                  value={agreementRegNo}
                  onChange={(e) => setAgreementRegNo(e.target.value)}
                  placeholder="MH-MUM-2024-8821"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Lease Start / Live Date
                </label>
                <input
                  type="date"
                  value={liveDate}
                  onChange={(e) => setLiveDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Landlord PAN (Optional)
                </label>
                <input
                  maxLength={10}
                  value={landlordPan}
                  onChange={(e) => setLandlordPan(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono uppercase text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Landlord GSTIN (Optional)
                </label>
                <input
                  maxLength={15}
                  value={landlordGstin}
                  onChange={(e) => setLandlordGstin(e.target.value.toUpperCase())}
                  placeholder="27ABCDE1234F1Z5"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono uppercase text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Lease Tenure (Months)
                </label>
                <input
                  type="number"
                  min="1"
                  value={leaseTermMonths}
                  onChange={(e) => setLeaseTermMonths(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white font-mono text-[#18181B] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Rent Reduction Request */}
          <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
              4. Existing Rent & Reduction Request
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Existing Monthly Rent (₹) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={currentRent}
                  onChange={(e) => setCurrentRent(e.target.value)}
                  placeholder="e.g. 150000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-sm font-bold text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Security Deposit Held (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                  placeholder="e.g. 600000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-sm font-semibold text-[#18181B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52525B] mb-1">
                  Requested Target Rent (₹/mo) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={targetRent}
                  onChange={(e) => setTargetRent(e.target.value)}
                  placeholder="e.g. 120000"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-sm font-bold text-[#F15A24] focus:outline-none"
                />
              </div>
            </div>

            {numericCurrent > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#52525B]">
                    Quick Target:
                  </span>
                  {[10, 15, 20, 25].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyTargetPreset(pct)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F3F4F6] hover:bg-[#FFF3EE] text-[#18181B] hover:text-[#F15A24] transition"
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
                {numericTarget > 0 && (
                  <span className="text-xs font-bold text-emerald-700">
                    Requested Cut: {previewReductionPct}% (₹
                    {Math.max(0, numericCurrent - numericTarget).toLocaleString("en-IN")}
                    /mo)
                  </span>
                )}
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#52525B] mb-1 text-xs">
                Justification / Remarks for Rent Reduction
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Market benchmark comparison in same ward, lower footfall, lease renewal alignment..."
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-xs text-[#18181B] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onChangeTab("requests")}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-bold text-[#52525B] hover:text-[#18181B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Submitting Request..." : "Submit Rent Reduction Request"}
            </button>
          </div>
        </form>
          )}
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
