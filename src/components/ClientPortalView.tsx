"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { NegotiationCase, PublicUser } from "@/types/portal";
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
  onRefresh,
}: ClientPortalViewProps) {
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
      .slice(0, 6)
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
        <div className="inline-flex rounded-xl bg-white border border-[#E5E7EB] p-1 self-start">
          <button
            onClick={() => onChangeTab("requests")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === "requests"
                ? "bg-[#F15A24] text-white"
                : "text-[#52525B] hover:text-[#18181B]"
            }`}
          >
            My Sites & Progress ({cases.length})
          </button>
          <button
            onClick={() => onChangeTab("submit")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
              tab === "submit"
                ? "bg-[#F15A24] text-white"
                : "text-[#52525B] hover:text-[#18181B]"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            New Rent Reduction Request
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
          {/* ROW 1: 3 MINI-RING WHITE CARDS + 1 SIGNAL ORANGE CTA CARD */}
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

          {/* ROW 2: VERTICAL RENT COMPARISON COLUMNS + SAVINGS TRAJECTORY */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-7">
              <VerticalRentColumnChart
                title="Before Rent vs After / Target Rent (My Sites)"
                badgeText={`${cases.length} Submitted Sites`}
                items={metrics.rentComparisonItems}
                emptyText="Submit your first commercial site to view rent savings columns."
              />
            </div>

            <div className="xl:col-span-5">
              <SavingsTrendAreaChart
                title="Potential & Secured Savings Curve"
                badgeText={`${metrics.approved}/${metrics.total} Done`}
                points={cases.slice(0, 6).map((c) => {
                  const eff = c.agreedRent ?? c.targetRent;
                  const saved = Math.max(0, c.currentRent - eff);
                  return {
                    label: c.propertyCode.slice(-5),
                    value: saved,
                    formatted: `₹${saved.toLocaleString("en-IN")}`,
                  };
                })}
              />
            </div>
          </div>

          {/* ROW 2B: LIVE CLIENT TIME GRAPH & STATUS MILESTONE PROGRESSION */}
          <ClientStatusTimelineChart
            cases={cases}
            onSelectAgreement={(c) => setAgreementCase(c)}
          />

          {/* ROW 3: TWO EQUAL DONUT CHARTS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <StageDonutChart
              title="My Sites Completion & Stage Mix"
              subtitle="Click any segment to filter your site list"
              badgeText="Live Progress"
              centerValue={`${metrics.approved}/${metrics.total}`}
              centerLabel="Sites Done"
              segments={[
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
              ]}
            />

            <StageDonutChart
              title="Portfolio Rent vs Savings Ratio"
              subtitle="Monthly & annual cost impact"
              badgeText="Financial View"
              centerValue={`₹${Math.round(metrics.monthlySaved / 1000)}k`}
              centerLabel="Saved / mo"
              segments={[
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
              ]}
            />
          </div>

          {/* Stage & Auto-Track Filter Chips */}
          <div className="rounded-2xl bg-white border border-[#D1D5DB] p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["ALL", "All Sites"],
                  ["PENDING", "Pending / Review"],
                  ["IN_DISCUSSION", "In Discussion"],
                  ["APPROVED", "Approved"],
                  ["REJECTED", "Rejected"],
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
                  ["ALL", "All Tracks", "bg-[#121214] text-white border-[#121214]"],
                  [
                    "RENT_NEGOTIATION",
                    "Rent Negotiation",
                    "bg-[#FF5800] text-white border-[#FF5800]",
                  ],
                  [
                    "LEASE_RENEWAL",
                    "Lease Renewal",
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

      {/* ==================== TAB 2: SUBMIT RENT REDUCTION REQUEST (GOVT FIELDS) ==================== */}
      {tab === "submit" && (
        <form
          onSubmit={handleSubmitSite}
          className="rounded-2xl bg-white border border-[#E5E7EB] p-6 sm:p-7 space-y-6 max-w-4xl"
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
