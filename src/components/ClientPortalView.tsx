"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { NegotiationCase, PublicUser } from "@/types/portal";
import { StatusBadge } from "./StatusBadge";
import { BeforeAfterRentChart, StageDonutChart } from "./PortalCharts";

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
  const [expandedId, setExpandedId] = useState<string | null>(null);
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
    if (stageFilter === "ALL") return cases;
    if (stageFilter === "PENDING") {
      return cases.filter(
        (c) => c.stage === "NOT_ASSIGNED" || c.stage === "ASSIGNED"
      );
    }
    return cases.filter((c) => c.stage === stageFilter);
  }, [cases, stageFilter]);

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
        <div className="space-y-5">
          {/* Top KPI Summary Cards (Matte Orange Hero + Matte White Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#F15A24] text-white p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/85">
                  Sites Done Summary
                </span>
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
                  {metrics.completionPct}% Done
                </span>
              </div>
              <div className="mt-2">
                <div className="text-3xl font-extrabold tabular-nums">
                  {metrics.approved}{" "}
                  <span className="text-base font-semibold text-white/85">
                    / {metrics.total} Done
                  </span>
                </div>
                <div className="text-xs text-white/90 mt-1">
                  {metrics.inDiscussion} In Discussion • {metrics.pending} Pending
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                Before Negotiated Rent
              </div>
              <div className="mt-2">
                <div className="text-2xl font-extrabold text-[#18181B] tabular-nums">
                  ₹{metrics.totalCurrentRent.toLocaleString("en-IN")}
                  <span className="text-xs font-medium text-[#52525B] ml-1">/mo</span>
                </div>
                <div className="text-xs text-[#52525B] mt-1">
                  Existing monthly portfolio submitted
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52525B] flex items-center justify-between">
                <span>Total Savings Secured</span>
                <TrendingDown className="w-4 h-4 text-[#F15A24]" />
              </div>
              <div className="mt-2">
                <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
                  ₹{metrics.monthlySaved.toLocaleString("en-IN")}
                  <span className="text-xs font-medium text-[#52525B] ml-1">/mo</span>
                </div>
                <div className="text-xs text-[#52525B] mt-1">
                  ₹{metrics.annualSaved.toLocaleString("en-IN")}/yr annual savings
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                  After Negotiated Rent
                </span>
                <span className="rounded-full bg-[#F3F4F6] text-[#18181B] px-2 py-0.5 text-[10px] font-bold">
                  {metrics.rejected} Rejected
                </span>
              </div>
              <div className="mt-2">
                <div className="text-2xl font-extrabold text-[#18181B] tabular-nums">
                  ₹{metrics.afterNegotiatedRent.toLocaleString("en-IN")}
                  <span className="text-xs font-medium text-[#52525B] ml-1">/mo</span>
                </div>
                <div className="text-xs text-[#52525B] mt-1">
                  Target portfolio: ₹{metrics.targetPortfolioRent.toLocaleString("en-IN")}/mo
                </div>
              </div>
            </div>
          </div>

          {/* Client Visual Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5">
              <StageDonutChart
                title="My Sites Completion & Stage Chart"
                subtitle="Click any segment to filter your site list"
                centerValue={`${metrics.approved}/${metrics.total}`}
                centerLabel="Sites Done"
                segments={[
                  {
                    label: "Done (Approved)",
                    value: metrics.approved,
                    color: "#059669",
                    onClick: () => setStageFilter("APPROVED"),
                  },
                  {
                    label: "In Discussion",
                    value: metrics.inDiscussion,
                    color: "#F15A24",
                    onClick: () => setStageFilter("IN_DISCUSSION"),
                  },
                  {
                    label: "Pending Review",
                    value: metrics.pending,
                    color: "#9CA3AF",
                    onClick: () => setStageFilter("PENDING"),
                  },
                  {
                    label: "Rejected",
                    value: metrics.rejected,
                    color: "#DC2626",
                    onClick: () => setStageFilter("REJECTED"),
                  },
                ]}
              />
            </div>

            <div className="xl:col-span-7">
              <BeforeAfterRentChart
                title="Rent Before vs After / Target (My Sites)"
                subtitle="Monthly rent savings & target breakdown per store"
                items={metrics.rentComparisonItems}
                emptyText="Submit your first commercial site to view rent savings charts."
              />
            </div>
          </div>

          {/* Stage Filter Chips */}
          <div className="flex flex-wrap items-center gap-2">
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
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                  stageFilter === key
                    ? "bg-[#18181B] text-white border-[#18181B]"
                    : "bg-white text-[#52525B] border-[#E5E7EB] hover:border-[#18181B]"
                }`}
              >
                {label}
              </button>
            ))}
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
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#F15A24] bg-[#FFF3EE] px-2 py-0.5 rounded-md">
                            {c.propertyCode}
                          </span>
                          <StatusBadge stage={c.stage} />
                          <span className="text-[11px] font-medium text-[#52525B]">
                            {c.premisesType}
                            {c.carpetAreaSqFt ? ` • ${c.carpetAreaSqFt} sq.ft.` : ""}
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
    </div>
  );
}
