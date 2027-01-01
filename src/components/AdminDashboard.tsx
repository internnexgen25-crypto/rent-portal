"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  FileText,
  CheckCircle2,
  Search,
  X,
  IndianRupee,
  Plus,
  Clock,
  Building2,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Lock,
  PlayCircle,
  PauseCircle,
  Users,
  UserPlus,
  Activity,
  TrendingDown,
  FileCheck2,
  Send,
  Trash2,
  AlertTriangle,
  Sparkles,
  Eye,
  EyeOff,
  Settings,
  RefreshCw,
  Calendar,
  TrendingUp,
} from "lucide-react";
import { parseSiteExcelBuffer } from "@/lib/siteExcel";
import { exportPortfolioExcel, ReportPreset } from "@/lib/exportExcel";
import {
  formatDateIN,
  REJECTION_REASONS,
  REPORT_PRESETS,
} from "@/lib/constants";
import { formatDuration } from "@/lib/phone";
import {
  AdminDealPipelineFunnel,
  AdminSlaHeatmap,
  HorizontalMetricChart,
  MiniRingKpiCard,
  MonthlySitesCompletionChart,
  SavingsTrendAreaChart,
  SignalActionKpiCard,
  StageDonutChart,
  TrackComparisonCard,
  VendorWorkloadChart,
  VerticalRentColumnChart,
} from "./PortalCharts";
import {
  buildMonthlyCohorts,
  buildVendorSummaries,
  evaluateCaseSla,
} from "@/lib/sla";
import { getEffectiveSavingsBaseline } from "@/lib/savingsEngine";
import {
  AppSettingsData,
  NegotiationCase,
  AutoBill,
  PublicUser,
  VendorAccessStatus,
  UserRole,
  NegotiationStage,
} from "@/types/portal";
import {
  AgreementStatusBadge,
  CaseTrackBadge,
  getCaseTrackTheme,
  StatusBadge,
  VendorAccessBadge,
} from "./StatusBadge";
import { AgreementDraftModal } from "./AgreementDraftModal";
import { SiteDetailView } from "./SiteDetailView";
import { PortalModal } from "./PortalModal";
import PdfPreviewModal from "./PdfPreviewModal";

export type AdminSubView =
  | "overview"
  | "clients"
  | "cases"
  | "lease-renewal"
  | "rent-negotiation"
  | "agreements"
  | "approvals"
  | "vendors"
  | "savings"
  | "reports"
  | "excel"
  | "calls"
  | "audit"
  | "users"
  | "settings";

interface AdminDashboardProps {
  user: PublicUser;
  subView: AdminSubView;
  onChangeSubView: (v: AdminSubView) => void;
  globalSearch: string;
  onChangeGlobalSearch: (q: string) => void;
  stageFilter: string;
  onChangeStageFilter: (s: string) => void;
  cases: NegotiationCase[];
  bills: AutoBill[];
  vendors: PublicUser[];
  users: PublicUser[];
  settings?: AppSettingsData;
  onRefresh: () => Promise<void>;
  openAddModalSignal?: number;
}

interface ParsedExcelPreview {
  propertyCode: string;
  clientName: string;
  premisesType?: string;
  clientCompany: string;
  clientEmail: string;
  landlordName: string;
  landlordPan?: string;
  landlordGstin?: string;
  agreementRegNo?: string;
  area: string;
  propertyAddress: string;
  storePhone: string;
  landlordPhone: string;
  currentRent: number;
  securityDeposit?: number;
  liveDate: string;
  leaseEndDate?: string;
  leaseTermMonths?: number;
  city: string;
  state: string;
  pincode?: string;
  wardZone?: string;
  carpetAreaSqFt?: number;
  notes?: string;
  targetRent: number;
  assignedNegotiator: string;
}

function pickRaw(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const match = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === candidate
    );
    if (match && row[match] !== undefined && row[match] !== null) {
      return row[match];
    }
  }
  return "";
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const val = pickRaw(row, candidates);
  return val === undefined || val === null ? "" : String(val).trim();
}

function parseExcelDate(val: unknown): string {
  if (typeof val === "number" && val > 20000) {
    const utcDate = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(utcDate.getTime())) {
      return utcDate.toISOString().slice(0, 10);
    }
  }
  return val ? String(val).trim() : "";
}

export function AdminDashboard({
  user,
  subView,
  onChangeSubView,
  globalSearch,
  onChangeGlobalSearch,
  stageFilter,
  onChangeStageFilter,
  cases,
  bills,
  vendors,
  users,
  settings,
  onRefresh,
  openAddModalSignal,
}: AdminDashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [detailCase, setDetailCase] = useState<NegotiationCase | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [clientFilter, setClientFilter] = useState<string>("ALL");
  const [trackFilter, setTrackFilter] = useState<string>("ALL");
  const [importClientId, setImportClientId] = useState<string>("");
  const [previewRows, setPreviewRows] = useState<ParsedExcelPreview[]>([]);
  const [uploadFileName, setUploadFileName] = useState("");
  const [initialAccess, setInitialAccess] =
    useState<VendorAccessStatus>("LOCKED");
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<NegotiationCase | null>(
    null
  );
  const [agreementModalCase, setAgreementModalCase] =
    useState<NegotiationCase | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NegotiationCase | null>(
    null
  );
  const [deletingSite, setDeletingSite] = useState(false);
  const [sendingSlaEmails, setSendingSlaEmails] = useState(false);
  const [slaEmailStatus, setSlaEmailStatus] = useState<string | null>(null);
  const [renewalPopupDismissed, setRenewalPopupDismissed] = useState(false);
  const [confirmingRenewalId, setConfirmingRenewalId] = useState<string | null>(null);

  const clients = useMemo(
    () => users.filter((u) => u.role === "CLIENT"),
    [users]
  );

  // Admin Inspect Edit state
  const [editStage, setEditStage] = useState<NegotiationStage>("NOT_ASSIGNED");
  const [editProposedRent, setEditProposedRent] = useState("");
  const [editAgreedRent, setEditAgreedRent] = useState("");
  const [editRevisedRentFrom, setEditRevisedRentFrom] = useState("");
  const [editDeclineReason, setEditDeclineReason] = useState("");
  const [editFeedbackPending, setEditFeedbackPending] = useState(false);
  const [editNextFollowUp, setEditNextFollowUp] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingInspect, setSavingInspect] = useState(false);

  // Admin ERP Settings state
  const [settingsForm, setSettingsForm] = useState<Partial<AppSettingsData>>({
    defaultLeaseDurationMonths: settings?.defaultLeaseDurationMonths ?? 36,
    defaultLegalCharges: settings?.defaultLegalCharges ?? 1800,
    defaultGstPercent: settings?.defaultGstPercent ?? 18,
    defaultServiceMonths: settings?.defaultServiceMonths ?? 6,
    defaultVendorFeeMonths: settings?.defaultVendorFeeMonths ?? 3,
    optionalRenewalOneMonthFee: settings?.optionalRenewalOneMonthFee ?? false,
    companyName: settings?.companyName ?? "Rental Portal Commercial Lease Desk",
    companyGstin: settings?.companyGstin ?? "",
    companyAddress: settings?.companyAddress ?? "",
    followUpReminderDays: settings?.followUpReminderDays ?? 180,
    slaDiscussionHours: settings?.slaDiscussionHours ?? 48,
    slaCloseDays: settings?.slaCloseDays ?? 8,
  });
  const [savingSettings, setSavingSettings] = useState(false);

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

  // Quick Add Store Form
  const [newForm, setNewForm] = useState({
    propertyCode: "",
    clientUserId: "",
    clientName: "",
    landlordName: "",
    area: "",
    propertyAddress: "",
    storePhone: "",
    landlordPhone: "",
    currentRent: "100000",
    liveDate: new Date().toISOString().slice(0, 10),
    city: "",
    assignedVendorId: "",
    vendorAccessStatus: "LOCKED" as VendorAccessStatus,
  });
  const [creatingSingle, setCreatingSingle] = useState(false);

  // Create User Login form
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "VENDOR" as UserRole,
  });
  const [creatingUser, setCreatingUser] = useState(false);
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [editUserForm, setEditUserForm] = useState({
    name: "",
    email: "",
    secondaryEmails: "",
    phone: "",
    role: "CLIENT" as UserRole,
    authorizedPerson: "",
    gstin: "",
    pan: "",
    registeredAddress: "",
    correspondingAddress: "",
    city: "",
    state: "",
    pincode: "",
    password: "",
  });
  const [showEditUserPassword, setShowEditUserPassword] = useState(false);
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [editUserError, setEditUserError] = useState<string | null>(null);

  React.useEffect(() => {
    if (openAddModalSignal && openAddModalSignal > 0) {
      setShowAddModal(true);
    }
  }, [openAddModalSignal]);

  const openInspect = (c: NegotiationCase) => {
    setSelectedCase(c);
    setEditStage(c.stage);
    setEditProposedRent(c.proposedRent ? String(c.proposedRent) : "");
    setEditAgreedRent(String(c.agreedRent ?? c.targetRent));
    setEditRevisedRentFrom(
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || ""
    );
    setEditDeclineReason(c.declineReason || "");
    setEditFeedbackPending(Boolean(c.rejectionFeedbackPending));
    setEditNextFollowUp(c.nextFollowUpAt ? c.nextFollowUpAt.slice(0, 10) : "");
    setEditDescription(c.description || c.notes || "");
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const analytics = useMemo(() => {
    const total = cases.length;
    const notAssigned = cases.filter((c) => c.stage === "NOT_ASSIGNED").length;
    const assigned = cases.filter((c) => c.stage === "ASSIGNED").length;
    const inDiscussion = cases.filter(
      (c) => c.stage === "IN_DISCUSSION"
    ).length;
    const rejected = cases.filter((c) => c.stage === "REJECTED").length;
    const approvedCases = cases.filter((c) => c.stage === "APPROVED");
    const approved = approvedCases.length;
    const lockedCount = cases.filter(
      (c) => c.vendorAccessStatus !== "ACTIVE" && c.stage !== "APPROVED" && c.stage !== "REJECTED"
    ).length;
    const activeForVendor = cases.filter(
      (c) => c.vendorAccessStatus === "ACTIVE"
    ).length;
    const totalCurrentRent = cases.reduce((acc, c) => acc + c.currentRent, 0);
    const afterNegotiatedRent = cases.reduce(
      (acc, c) =>
        acc + (c.stage === "APPROVED" && c.agreedRent ? c.agreedRent : c.currentRent),
      0
    );
    const approvedBeforeRent = approvedCases.reduce(
      (acc, c) => acc + c.currentRent,
      0
    );
    const approvedRevisedRent = approvedCases.reduce(
      (acc, c) => acc + (c.agreedRent ?? c.currentRent),
      0
    );
    const pendingPoolRent = cases
      .filter((c) => c.stage !== "APPROVED")
      .reduce((acc, c) => acc + c.currentRent, 0);
    const targetPortfolioRent = cases.reduce((acc, c) => acc + c.targetRent, 0);
    const monthlySavings = approvedCases.reduce(
      (acc, c) =>
        acc +
        (c.savings?.monthlySavings ??
          Math.max(0, getEffectiveSavingsBaseline(c) - (c.agreedRent ?? c.currentRent))),
      0
    );
    const projectedPipelineMonthly = cases
      .filter(
        (c) =>
          c.stage === "NOT_ASSIGNED" ||
          c.stage === "ASSIGNED" ||
          c.stage === "IN_DISCUSSION"
      )
      .reduce((acc, c) => {
        const baseline = getEffectiveSavingsBaseline(c);
        const refRent =
          c.agreedRent && c.agreedRent < baseline ? c.agreedRent : c.targetRent;
        return (
          acc +
          (c.savings?.projectedMonthlySavings ?? Math.max(0, baseline - refRent))
        );
      }, 0);
    const annualSavings = monthlySavings * 12;
    const weightedPortfolioReductionPct =
      totalCurrentRent > 0
        ? Number(((monthlySavings / totalCurrentRent) * 100).toFixed(1))
        : 0;
    const avgApprovedPct =
      approved > 0
        ? Number(
            (
              approvedCases.reduce((acc, c) => {
                const base = getEffectiveSavingsBaseline(c);
                const pctVal =
                  c.approvedPercent ??
                  (base > 0 && c.agreedRent
                    ? ((base - c.agreedRent) / base) * 100
                    : 0);
                return acc + pctVal;
              }, 0) / approved
            ).toFixed(1)
          )
        : 0;
    const totalBilled = bills.reduce((acc, b) => acc + b.totalBillAmount, 0);
    const pendingAgreementsCount = cases.filter(
      (c) => c.agreementStatus === "PENDING_ADMIN"
    ).length;
    const approvedAwaitingDraftCount = cases.filter(
      (c) => c.stage === "APPROVED" && c.agreementStatus === "NONE"
    ).length;
    const unbilledApprovedCases = cases.filter(
      (c) => c.stage === "APPROVED" && !c.billId
    );
    const unbilledApprovedCount = unbilledApprovedCases.length;
    const unbilledEstimatedRevenue = unbilledApprovedCases.reduce((s, c) => {
      const mSave =
        c.savings?.monthlySavings ??
        Math.max(0, getEffectiveSavingsBaseline(c) - (c.agreedRent ?? c.currentRent));
      return s + Math.round((mSave * 6 + 1800) * 1.18);
    }, 0);
    const actualRemainingLeaseSavings = approvedCases.reduce((acc, c) => {
      const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
      const monthly =
        c.savings?.monthlySavings ??
        Math.max(0, getEffectiveSavingsBaseline(c) - (c.agreedRent ?? c.currentRent));
      return acc + (c.savings?.remainingLeaseSavings ?? monthly * remMonths);
    }, 0);
    const projectedRemainingLeaseSavings = cases
      .filter(
        (c) =>
          c.stage === "NOT_ASSIGNED" ||
          c.stage === "ASSIGNED" ||
          c.stage === "IN_DISCUSSION"
      )
      .reduce((acc, c) => {
        const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
        const baseline = getEffectiveSavingsBaseline(c);
        const refRent =
          c.agreedRent && c.agreedRent < baseline ? c.agreedRent : c.targetRent;
        const monthly = Math.max(0, baseline - refRent);
        return acc + (c.savings?.projectedRemainingLeaseSavings ?? monthly * remMonths);
      }, 0);
    const nearExpiryRenewalsPending = cases
      .filter(
        (c) =>
          c.stage !== "REJECTED" &&
          typeof c.daysToExpiry === "number" &&
          c.daysToExpiry <= 125 &&
          !c.leaseRenewalEnabled
      )
      .sort((a, b) => (a.daysToExpiry ?? 999) - (b.daysToExpiry ?? 999));
    const nearExpiryAllCount = cases.filter(
      (c) =>
        c.stage !== "REJECTED" &&
        typeof c.daysToExpiry === "number" &&
        c.daysToExpiry <= 125
    ).length;

    const negCases = cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION");
    const renCases = cases.filter((c) => c.caseTrack === "LEASE_RENEWAL");
    const summarizeTrack = (list: NegotiationCase[]) => ({
      count: list.length,
      approved: list.filter((c) => c.stage === "APPROVED").length,
      beforeRent: list.reduce((s, c) => s + c.currentRent, 0),
      savedMonthly: list
        .filter((c) => c.stage === "APPROVED")
        .reduce(
          (s, c) =>
            s +
            (c.savings?.monthlySavings ??
              Math.max(0, getEffectiveSavingsBaseline(c) - (c.agreedRent ?? c.currentRent))),
          0
        ),
    });
    const negTrackStats = summarizeTrack(negCases);
    const renTrackStats = summarizeTrack(renCases);

    const stateMap = new Map<string, { state: string; beforeRent: number; count: number }>();
    for (const c of cases) {
      const label = c.state?.trim() || c.city?.trim() || c.area?.trim() || "Other";
      const cur = stateMap.get(label) || { state: label, beforeRent: 0, count: 0 };
      cur.beforeRent += c.currentRent;
      cur.count += 1;
      stateMap.set(label, cur);
    }
    const statePortfolioTop = Array.from(stateMap.values())
      .sort((a, b) => b.beforeRent - a.beforeRent)
      .slice(0, 5);

    const allCalls = cases.flatMap((c) =>
      (c.callLogs || []).map((log) => ({
        ...log,
        propertyCode: c.propertyCode,
        clientName: c.clientName,
        area: c.area,
      }))
    );
    allCalls.sort(
      (a, b) =>
        new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    );

    const receivedCalls = allCalls.filter(
      (c) => c.outcome === "ATTENDED"
    ).length;
    const notReceivedCalls = allCalls.filter(
      (c) => c.outcome === "NOT_ATTENDED"
    ).length;
    const incomingCalls = allCalls.filter(
      (c) => c.direction === "INCOMING"
    ).length;
    const outgoingCalls = allCalls.filter(
      (c) => c.direction === "OUTGOING"
    ).length;
    const totalTalkSec = allCalls
      .filter((c) => c.outcome === "ATTENDED")
      .reduce((acc, c) => acc + (c.durationSeconds || 0), 0);

    const allAuditLogs = cases
      .flatMap((c) =>
        (c.auditTrail || []).map((a) => ({
          ...a,
          propertyCode: c.propertyCode,
          clientName: c.clientName,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

    const vendorSummaries = vendors.map((v) => {
      const assignedCases = cases.filter((c) => c.assignedVendorId === v.id);
      const activeCount = assignedCases.filter(
        (c) => c.vendorAccessStatus === "ACTIVE"
      ).length;
      const callsCount = assignedCases.reduce(
        (acc, c) => acc + (c.callLogs?.length || 0),
        0
      );
      const approvedCount = assignedCases.filter(
        (c) => c.stage === "APPROVED"
      ).length;
      return {
        vendor: v,
        assignedCount: assignedCases.length,
        activeCount,
        callsCount,
        approvedCount,
      };
    });

    const pct = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 100) : 0;

    const clientSummaries = clients.map((cl) => {
      const owned = cases.filter(
        (c) => c.clientUserId === cl.id || c.clientAccount?.id === cl.id
      );
      const ownedRent = owned.reduce((acc, c) => acc + c.currentRent, 0);
      const ownedApproved = owned.filter((c) => c.stage === "APPROVED");
      const ownedSavings = ownedApproved.reduce(
        (acc, c) =>
          acc + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
        0
      );
      return {
        client: cl,
        siteCount: owned.length,
        totalRent: ownedRent,
        approvedCount: ownedApproved.length,
        monthlySavings: ownedSavings,
      };
    });

    // 5 Stages Capsule Analytics Bars
    const capsuleBars = [
      {
        label: "Not Assigned",
        count: notAssigned,
        percent: pct(notAssigned, total),
        highlight: false,
        filter: "NOT_ASSIGNED",
      },
      {
        label: "Assigned",
        count: assigned,
        percent: pct(assigned, total),
        highlight: false,
        filter: "ASSIGNED",
      },
      {
        label: "Discussion",
        count: inDiscussion,
        percent: pct(inDiscussion, total),
        highlight: false,
        filter: "IN_DISCUSSION",
      },
      {
        label: "Rejected",
        count: rejected,
        percent: pct(rejected, total),
        highlight: false,
        filter: "REJECTED",
      },
      {
        label: "Approved",
        count: approved,
        percent: pct(approved, total),
        highlight: true,
        filter: "APPROVED",
      },
    ];

    const rentComparisonItems = [...cases]
      .sort((a, b) => {
        const rank = (s: NegotiationStage) =>
          s === "APPROVED" ? 0 : s === "IN_DISCUSSION" ? 1 : 2;
        return rank(a.stage) - rank(b.stage);
      })
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        code: c.propertyCode,
        label: c.clientAccount?.name
          ? `${c.clientAccount.name} • ${c.clientName}`
          : c.clientName,
        beforeRent: c.currentRent,
        afterRent:
          c.agreedRent ??
          (c.stage === "APPROVED" ? c.currentRent : c.targetRent),
        isApproved: c.stage === "APPROVED",
      }));

    const priorityAgreementCases = [...cases]
      .sort((a, b) => {
        const rank = (c: NegotiationCase) =>
          c.agreementStatus === "PENDING_ADMIN"
            ? 0
            : c.stage === "APPROVED" && c.agreementStatus === "NONE"
            ? 1
            : c.stage === "APPROVED"
            ? 2
            : 3;
        return rank(a) - rank(b);
      })
      .slice(0, 5);

    const callConnectRatePct =
      allCalls.length > 0
        ? Math.round((receivedCalls / allCalls.length) * 100)
        : 0;

    return {
      total,
      notAssigned,
      assigned,
      inDiscussion,
      rejected,
      approved,
      lockedCount,
      activeForVendor,
      totalCurrentRent,
      afterNegotiatedRent,
      approvedBeforeRent,
      approvedRevisedRent,
      pendingPoolRent,
      targetPortfolioRent,
      monthlySavings,
      projectedPipelineMonthly,
      annualSavings,
      weightedPortfolioReductionPct,
      avgApprovedPct,
      totalBilled,
      pendingAgreementsCount,
      approvedAwaitingDraftCount,
      unbilledApprovedCount,
      unbilledEstimatedRevenue,
      actualRemainingLeaseSavings,
      projectedRemainingLeaseSavings,
      nearExpiryRenewalsPending,
      nearExpiryAllCount,
      negTrackStats,
      renTrackStats,
      statePortfolioTop,
      priorityAgreementCases,
      callConnectRatePct,
      allCalls,
      receivedCalls,
      notReceivedCalls,
      incomingCalls,
      outgoingCalls,
      totalTalkSec,
      allAuditLogs,
      vendorSummaries,
      clientSummaries,
      capsuleBars,
      rentComparisonItems,
    };
  }, [cases, vendors, clients, bills]);

  const slaAnalytics = useMemo(() => {
    const nowMs = Date.now();
    const vendorRows = buildVendorSummaries(cases, vendors, nowMs);
    const monthlyCohorts = buildMonthlyCohorts(cases, nowMs);
    const slaItems = cases.map((c) => evaluateCaseSla(c, nowMs));
    return { vendorRows, monthlyCohorts, slaItems };
  }, [cases, vendors]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      const q = globalSearch.toLowerCase().trim();
      const matchesQ =
        !q ||
        c.clientName.toLowerCase().includes(q) ||
        (c.clientAccount?.name || "").toLowerCase().includes(q) ||
        (c.clientAccount?.email || "").toLowerCase().includes(q) ||
        c.propertyCode.toLowerCase().includes(q) ||
        c.landlordName.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.propertyAddress.toLowerCase().includes(q) ||
        c.assignedNegotiator.toLowerCase().includes(q);
      const matchesStage = stageFilter === "ALL" || c.stage === stageFilter;
      const matchesTrack = trackFilter === "ALL" || c.caseTrack === trackFilter;
      const matchesClient =
        clientFilter === "ALL" ||
        (clientFilter === "ADMIN_DIRECT"
          ? !c.clientUserId && !c.clientAccount
          : c.clientUserId === clientFilter || c.clientAccount?.id === clientFilter);
      return matchesQ && matchesStage && matchesTrack && matchesClient;
    });
  }, [cases, globalSearch, stageFilter, trackFilter, clientFilter]);

  const handleDownloadSampleExcel = async () => {
    const XLSX = await import("xlsx");
    const sample = [
      {
        "Store ID": "STR-101",
        "Store Name": "Andheri Flagship Retail",
        Client: "Davaindia",
        "Landlord Name": "Ramesh Kulkarni",
        "Short Address": "Andheri East, Mumbai",
        "Full Complete Address":
          "Shop 4 & 5, Ground Floor, Solaris Commercial Hub, Saki Vihar Rd, Andheri East, Mumbai 400072",
        "Store Contact No": "+91 22 4012 8890",
        "Landlord Contact No": "+91 98201 44510",
        "Existing Rent": 145000,
        "Live Date": "2023-06-15",
      },
      {
        "Store ID": "STR-102",
        "Store Name": "Indiranagar Commercial Site",
        Client: "Metro Retail Pvt Ltd",
        "Landlord Name": "Suresh Gowda",
        "Short Address": "Indiranagar 100ft Rd, Bengaluru",
        "Full Complete Address":
          "Plot 22, 100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038",
        "Store Contact No": "+91 80 4120 3310",
        "Landlord Contact No": "+91 99002 78123",
        "Existing Rent": 190000,
        "Live Date": "2024-01-10",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stores");
    XLSX.writeFile(wb, "rental-portal-sites-template.xlsx");
    showToast("Sample Store Excel template downloaded.");
  };

  const handleExportReport = async () => {
    await exportPortfolioExcel({ cases, role: "ADMIN", bills });
    showToast("Exported master stores summary Excel (.xlsx).");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);

    const buffer = await file.arrayBuffer();
    const parsedRows = await parseSiteExcelBuffer(buffer);
    const parsed: ParsedExcelPreview[] = parsedRows.map((r) => ({
      propertyCode: r.propertyCode,
      clientName: r.clientName,
      premisesType: r.premisesType,
      clientCompany: r.clientCompany,
      clientEmail: r.clientEmail,
      landlordName: r.landlordName,
      landlordPan: r.landlordPan,
      landlordGstin: r.landlordGstin,
      agreementRegNo: r.agreementRegNo,
      area: r.area,
      propertyAddress: r.propertyAddress,
      storePhone: r.storePhone,
      landlordPhone: r.landlordPhone,
      currentRent: r.currentRent,
      securityDeposit: r.securityDeposit,
      liveDate: r.liveDate,
      leaseEndDate: r.leaseEndDate,
      leaseTermMonths: r.leaseTermMonths,
      city: r.city,
      state: r.state,
      pincode: r.pincode,
      wardZone: r.wardZone,
      carpetAreaSqFt: r.carpetAreaSqFt,
      notes: r.notes,
      targetRent: r.targetRent,
      assignedNegotiator: r.assignedNegotiator,
    }));

    setPreviewRows(parsed);
    onChangeSubView("excel");
  };

  const handleConfirmImport = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: previewRows.map((r) => ({
            ...r,
            clientUserId: importClientId || undefined,
            vendorAccessStatus: initialAccess,
          })),
        }),
      });
      if (!res.ok) throw new Error("Import failed");
      const data = await res.json();
      setPreviewRows([]);
      setUploadFileName("");
      setImportClientId("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await onRefresh();
      showToast(`Loaded ${data.importedCount} stores into database!`);
      onChangeSubView("cases");
    } catch {
      showToast("Could not import Excel rows.");
    } finally {
      setImporting(false);
    }
  };

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.clientName.trim()) return;
    setCreatingSingle(true);
    try {
      const res = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: [
            {
              ...newForm,
              clientUserId: newForm.clientUserId || undefined,
              currentRent: Number(newForm.currentRent) || 100000,
              targetRent: Math.round((Number(newForm.currentRent) || 100000) * 0.85),
              assignedVendorId: newForm.assignedVendorId || undefined,
            },
          ],
        }),
      });
      if (res.ok) {
        setShowAddModal(false);
        setNewForm({
          propertyCode: "",
          clientUserId: "",
          clientName: "",
          landlordName: "",
          area: "",
          propertyAddress: "",
          storePhone: "",
          landlordPhone: "",
          currentRent: "100000",
          liveDate: new Date().toISOString().slice(0, 10),
          city: "",
          assignedVendorId: "",
          vendorAccessStatus: "LOCKED",
        });
        await onRefresh();
        showToast("Store added to database.");
      }
    } finally {
      setCreatingSingle(false);
    }
  };

  const handleVendorAssign = async (caseId: string, vendorId: string) => {
    await fetch(`/api/cases/${caseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedVendorId: vendorId || null }),
    });
    await onRefresh();
    showToast(vendorId ? "Vendor assigned (Stage: Assigned)." : "Store unassigned.");
  };

  const handleAccessChange = async (
    caseId: string,
    vendorAccessStatus: VendorAccessStatus
  ) => {
    await fetch(`/api/cases/${caseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorAccessStatus }),
    });
    await onRefresh();
    showToast(`Vendor access set to ${vendorAccessStatus}.`);
  };

  const handleSaveInspectUpdates = async () => {
    if (!selectedCase) return;
    setSavingInspect(true);
    try {
      const agreedNum = Number(editAgreedRent);
      const proposedNum = Number(editProposedRent);
      const res = await fetch(`/api/cases/${selectedCase.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: editStage,
          proposedRent: proposedNum > 0 ? proposedNum : undefined,
          agreedRent: agreedNum > 0 ? agreedNum : undefined,
          revisedRentEffectiveDate: editRevisedRentFrom.trim() || undefined,
          rejectionFeedbackPending: editFeedbackPending,
          nextFollowUpAt: editNextFollowUp || undefined,
          declineReason:
            editStage === "REJECTED" || editFeedbackPending
              ? editDeclineReason.trim() || editDescription.trim() || "Landlord Not Ready"
              : undefined,
          description: editDescription,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedCase(data.case);
        await onRefresh();
        showToast("Store stage, amount & description updated.");
      }
    } finally {
      setSavingInspect(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setCreatingUser(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setUserError(data.error || "Could not create user.");
        return;
      }
      setUserForm({
        name: "",
        email: "",
        phone: "",
        password: "",
        role: "VENDOR",
      });
      await onRefresh();
      showToast(`Created ${data.user.role} login for ${data.user.name}.`);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (userId: string, active: boolean) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, active }),
    });
    if (res.ok) {
      await onRefresh();
      showToast(active ? "User activated." : "User deactivated.");
    }
  };

  const openEditUserModal = (u: PublicUser) => {
    setEditUserError(null);
    setShowEditUserPassword(false);
    setEditingUser(u);
    setEditUserForm({
      name: u.name || "",
      email: u.email || "",
      secondaryEmails:
        ((u as PublicUser & { secondaryEmails?: string }).secondaryEmails) || "",
      phone: u.phone || "",
      role: u.role,
      authorizedPerson: u.authorizedPerson || "",
      gstin: u.gstin || "",
      pan: u.pan || "",
      registeredAddress: u.registeredAddress || "",
      correspondingAddress: u.correspondingAddress || "",
      city: u.city || "",
      state: u.state || "",
      pincode: u.pincode || "",
      password: "",
    });
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditUserError(null);
    setSavingUserEdit(true);
    try {
      const payload: Record<string, unknown> = {
        userId: editingUser.id,
        name: editUserForm.name,
        email: editUserForm.email,
        secondaryEmails: editUserForm.secondaryEmails,
        phone: editUserForm.phone,
        role: editUserForm.role,
        authorizedPerson: editUserForm.authorizedPerson,
        gstin: editUserForm.gstin,
        pan: editUserForm.pan,
        registeredAddress: editUserForm.registeredAddress,
        correspondingAddress: editUserForm.correspondingAddress,
        city: editUserForm.city,
        state: editUserForm.state,
        pincode: editUserForm.pincode,
      };
      if (editUserForm.password.trim()) {
        payload.password = editUserForm.password.trim();
      }
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditUserError(data.error || "Could not update user.");
        return;
      }
      setEditingUser(null);
      await onRefresh();
      showToast(`Updated ${data.user.name} cleanly.`);
    } catch {
      setEditUserError("Network error while saving user updates.");
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleConfirmDeleteSite = async () => {
    if (!deleteTarget) return;
    setDeletingSite(true);
    try {
      const res = await fetch(`/api/cases/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "Could not delete site.");
        return;
      }
      const deletedCode = deleteTarget.propertyCode;
      if (selectedCase?.id === deleteTarget.id) {
        setSelectedCase(null);
      }
      setDeleteTarget(null);
      await onRefresh();
      showToast(`Deleted site ${deletedCode} cleanly.`);
    } finally {
      setDeletingSite(false);
    }
  };

  const handleDispatchSlaEmails = async () => {
    setSendingSlaEmails(true);
    setSlaEmailStatus(null);
    try {
      const res = await fetch("/api/alerts/sla", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Could not send SLA alert emails.";
        setSlaEmailStatus(msg);
        showToast(msg);
        return;
      }
      const r = data.report;
      const msg = `Dispatched ${r.sent} SLA alert email(s) via SMTP${
        r.recipients?.length ? ` (${r.recipients.join(", ")})` : ""
      }.`;
      setSlaEmailStatus(msg);
      showToast(`Sent ${r.sent} SLA alert emails cleanly.`);
    } catch {
      setSlaEmailStatus("Network error while sending SLA alert emails.");
    } finally {
      setSendingSlaEmails(false);
    }
  };

  const handleConfirmLeaseRenewal = async (c: NegotiationCase) => {
    setConfirmingRenewalId(c.id);
    try {
      const patchRes = await fetch(`/api/cases/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseTrack: "LEASE_RENEWAL",
          leaseRenewalEnabled: true,
        }),
      });
      if (!patchRes.ok) {
        showToast("Could not confirm lease renewal on site.");
        return;
      }
      await fetch("/api/alerts/sla", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: c.id,
          mode: "LEASE_RENEWAL_CONFIRM",
        }),
      });
      await onRefresh();
      showToast(
        `Lease renewal confirmed & email alert dispatched for ${c.propertyCode}.`
      );
    } finally {
      setConfirmingRenewalId(null);
    }
  };

  const inspectBaselineRent = selectedCase
    ? getEffectiveSavingsBaseline({
        caseTrack: selectedCase.caseTrack,
        currentRent: selectedCase.currentRent,
        proposedRent:
          Number(editProposedRent) > 0
            ? Number(editProposedRent)
            : selectedCase.proposedRent,
      })
    : 0;
  const inspectPreviewPct =
    selectedCase && Number(editAgreedRent) > 0 && inspectBaselineRent > 0
      ? Number(
          (
            ((inspectBaselineRent - Number(editAgreedRent)) /
              inspectBaselineRent) *
            100
          ).toFixed(2)
        )
      : 0;

  const activeDetailCase = detailCase
    ? cases.find((c) => c.id === detailCase.id) || detailCase
    : null;

  if (activeDetailCase) {
    return (
      <div className="space-y-4">
        <SiteDetailView
          siteCase={activeDetailCase}
          role="ADMIN"
          onBack={() => setDetailCase(null)}
          onRefresh={onRefresh}
          onOpenAgreementModal={(c) => setAgreementModalCase(c)}
          onOpenInspectEdit={(c) => {
            setDetailCase(null);
            openInspect(c);
          }}
        />
        {agreementModalCase && (
          <AgreementDraftModal
            siteCase={agreementModalCase}
            role="ADMIN"
            onClose={() => setAgreementModalCase(null)}
            onSaved={async () => {
              await onRefresh();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 rounded-xl bg-[#18181B] text-white px-4 py-3 shadow-lg border border-[#F15A24] flex items-center gap-2.5 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[#F15A24] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* ==================== 1. ONE-SIGHT EXPLAINABLE OVERVIEW DASHBOARD ==================== */}
      {subView === "overview" && (() => {
        const criticalSlaTotal = slaAnalytics.slaItems.filter(
          (s) => s.heatTier === "CRITICAL"
        ).length;
        const hotSlaTotal = slaAnalytics.slaItems.filter(
          (s) => s.heatTier === "HOT"
        ).length;
        const pct = (part: number) =>
          analytics.total > 0 ? Math.round((part / analytics.total) * 100) : 0;

        return (
        <div className="space-y-4 animate-fade-up">
          {/* ONE-SIGHT EXECUTIVE COMMAND RIBBON */}
          <div className="rounded-2xl bg-gradient-to-r from-[#121214] via-[#1B1319] to-[#121214] text-white p-4 sm:p-5 border border-white/10 shadow-md flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FFAC80]">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5800]" />
                One-Sight Portfolio Command Summary
              </div>
              <div className="text-sm sm:text-base font-extrabold text-white leading-snug">
                {analytics.total} Stores (₹
                {analytics.totalCurrentRent.toLocaleString("en-IN")}/mo base) •{" "}
                <span className="text-[#FFAC80]">
                  ₹{analytics.monthlySavings.toLocaleString("en-IN")}/mo Actual Saved (
                  {analytics.weightedPortfolioReductionPct}%)
                </span>{" "}
                •{" "}
                <span className="text-emerald-400">
                  ₹{analytics.projectedPipelineMonthly.toLocaleString("en-IN")}/mo Pipeline
                </span>
              </div>
              <p className="text-[11px] text-white/70">
                Click any priority badge to act immediately on unassigned stores, locked desks, SLA alerts, or legal deeds.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportReport}
                className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel
              </button>
              <a
                href="/api/cases/summary-pdf"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                Summary PDF
              </a>
              {analytics.notAssigned > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeStageFilter("NOT_ASSIGNED");
                    onChangeSubView("cases");
                  }}
                  className="rounded-xl bg-white/10 hover:bg-[#FF5800] text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5"
                >
                  <span className="w-2 h-2 rounded-full bg-[#FFAC80]" />
                  {analytics.notAssigned} Unassigned
                </button>
              )}
              {analytics.lockedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeStageFilter("ALL");
                    onChangeSubView("cases");
                  }}
                  className="rounded-xl bg-white/10 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3 h-3 text-[#FFAC80]" />
                  {analytics.lockedCount} Locked Desks
                </button>
              )}
              {analytics.nearExpiryRenewalsPending.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRenewalPopupDismissed(false)}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5 shadow-sm animate-pulse"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {analytics.nearExpiryRenewalsPending.length} Lease Expiring ≤4m
                </button>
              )}
              {criticalSlaTotal + hotSlaTotal > 0 && (
                <button
                  type="button"
                  onClick={handleDispatchSlaEmails}
                  disabled={sendingSlaEmails}
                  className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5 shadow-sm"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {criticalSlaTotal} Critical / {hotSlaTotal} Hot SLA
                </button>
              )}
              {(analytics.pendingAgreementsCount > 0 ||
                analytics.approvedAwaitingDraftCount > 0) && (
                <button
                  type="button"
                  onClick={() => onChangeSubView("agreements")}
                  className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1.5 text-[11px] font-bold transition inline-flex items-center gap-1.5"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  {analytics.pendingAgreementsCount > 0
                    ? `${analytics.pendingAgreementsCount} Deeds Pending Approval`
                    : `${analytics.approvedAwaitingDraftCount} Awaiting Draft`}
                </button>
              )}
            </div>
          </div>

          {/* ROW 1: 3 ACCURATE MINI-RING KPI CARDS + 1 SIGNAL ORANGE CTA CARD */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            <MiniRingKpiCard
              metric={String(analytics.total)}
              title="Sites"
              subtitle={`${analytics.approved} Approved • ${analytics.inDiscussion} In Discussion`}
              ringValue={`${pct(analytics.approved)}%`}
              ringPercent={pct(analytics.approved)}
              ringColor="#FF5800"
              ringTrackColor="#FFAC80"
              legends={[
                {
                  label: `RENT NEGOTIATION (${analytics.negTrackStats.count})`,
                  color: "#FF5800",
                },
                {
                  label: `LEASE RENEWAL (${analytics.renTrackStats.count})`,
                  color: "#2563EB",
                },
              ]}
              onAddClick={() => {
                setTrackFilter("ALL");
                onChangeStageFilter("ALL");
                onChangeSubView("cases");
              }}
            />

            <MiniRingKpiCard
              metric={`₹${Math.round(analytics.totalCurrentRent / 1000).toLocaleString("en-IN")}k`}
              title="Before Rent"
              subtitle={`Portfolio Weighted Cut: ${analytics.weightedPortfolioReductionPct}%`}
              ringValue={`${analytics.weightedPortfolioReductionPct}%`}
              ringPercent={Math.min(100, Math.max(4, analytics.weightedPortfolioReductionPct))}
              ringColor="#FF5800"
              ringTrackColor="#FFAC80"
              legends={[
                {
                  label: `REVISED PORTF. (₹${analytics.afterNegotiatedRent.toLocaleString("en-IN")})`,
                  color: "#121214",
                },
                {
                  label: `PIPELINE TARGET (₹${analytics.targetPortfolioRent.toLocaleString("en-IN")})`,
                  color: "#FFAC80",
                },
              ]}
              onAddClick={() => onChangeSubView("cases")}
            />

            <MiniRingKpiCard
              metric={String(analytics.allCalls.length)}
              title="Calls"
              subtitle={`${analytics.callConnectRatePct}% Connect • ${formatDuration(analytics.totalTalkSec)}`}
              ringValue={`${analytics.callConnectRatePct}%`}
              ringPercent={analytics.callConnectRatePct}
              segments={
                analytics.allCalls.length > 0
                  ? [
                      { value: analytics.receivedCalls, color: "#FF5800" },
                      { value: analytics.notReceivedCalls, color: "#121214" },
                    ]
                  : undefined
              }
              legends={[
                {
                  label: `ATTENDED (${analytics.receivedCalls})`,
                  color: "#FF5800",
                },
                {
                  label: `MISSED (${analytics.notReceivedCalls})`,
                  color: "#121214",
                },
                {
                  label: `ACTIVE DESKS (${analytics.activeForVendor})`,
                  color: "#FFAC80",
                },
              ]}
              onAddClick={() => onChangeSubView("calls")}
            />

            <SignalActionKpiCard
              eyebrow={`Secured across ${analytics.approved} approved • ${analytics.actualRemainingLeaseSavings > 0 ? `₹${analytics.actualRemainingLeaseSavings.toLocaleString("en-IN")} Lease-Left Saved` : `${analytics.unbilledApprovedCount} awaiting bill`}`}
              amount={`₹${analytics.monthlySavings.toLocaleString("en-IN")}`}
              unit={`/mo (₹${Math.round(analytics.annualSavings / 1000).toLocaleString("en-IN")}k/yr)`}
              ctaLabel={
                analytics.pendingAgreementsCount > 0
                  ? `Approve ${analytics.pendingAgreementsCount} Deeds`
                  : "Agreements"
              }
              onClick={() => onChangeSubView("agreements")}
              tone="orange"
            />
          </div>

          {/* ROW 1A-GROWTH: BUSINESS GROWTH & VALUE-ADD PIPELINE CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() =>
                analytics.nearExpiryRenewalsPending.length > 0
                  ? setRenewalPopupDismissed(false)
                  : onChangeSubView("lease-renewal")
              }
              className="text-left rounded-2xl bg-white border border-amber-200 hover:border-amber-400 p-4 transition-all duration-200 hover:shadow-md flex items-start justify-between gap-3 group"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
                  <Calendar className="w-3 h-3" />4-Month Pre-Expiry Desk
                </div>
                <div className="text-base font-extrabold text-[#121214]">
                  {analytics.nearExpiryAllCount} Stores Near Lease End
                </div>
                <div className="text-[11px] text-[#52525B]">
                  {analytics.nearExpiryRenewalsPending.length > 0
                    ? `${analytics.nearExpiryRenewalsPending.length} awaiting Admin confirmation & email alert`
                    : "All pre-expiry stores tracked for renewal retention"}
                </div>
              </div>
              <span className="rounded-xl bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-bold group-hover:bg-amber-600 group-hover:text-white transition shrink-0">
                Review →
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeStageFilter("APPROVED");
                onChangeSubView("cases");
              }}
              className="text-left rounded-2xl bg-white border border-emerald-200 hover:border-emerald-400 p-4 transition-all duration-200 hover:shadow-md flex items-start justify-between gap-3 group"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  <IndianRupee className="w-3 h-3" />Unbilled Fee Revenue
                </div>
                <div className="text-base font-extrabold text-[#121214] tabular-nums">
                  ₹{analytics.unbilledEstimatedRevenue.toLocaleString("en-IN")} Ready to Bill
                </div>
                <div className="text-[11px] text-[#52525B]">
                  {analytics.unbilledApprovedCount} approved store(s) eligible for 6-mo fee + ₹1,800 legal + GST
                </div>
              </div>
              <span className="rounded-xl bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-bold group-hover:bg-emerald-600 group-hover:text-white transition shrink-0">
                Bill Now →
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSubView("savings")}
              className="text-left rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#FF5800] p-4 transition-all duration-200 hover:shadow-md flex items-start justify-between gap-3 group"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FF5800] bg-[#FFF3ED] px-2.5 py-0.5 rounded-full">
                  <TrendingUp className="w-3 h-3" />Full Lease-Left Value
                </div>
                <div className="text-base font-extrabold text-[#121214] tabular-nums">
                  ₹{analytics.actualRemainingLeaseSavings.toLocaleString("en-IN")} Unlocked
                </div>
                <div className="text-[11px] text-[#52525B] tabular-nums">
                  + ₹{analytics.projectedRemainingLeaseSavings.toLocaleString("en-IN")} active pipeline remaining-lease potential
                </div>
              </div>
              <span className="rounded-xl bg-[#FFF3ED] text-[#FF5800] px-2.5 py-1 text-[11px] font-bold group-hover:bg-[#FF5800] group-hover:text-white transition shrink-0">
                Matrix →
              </span>
            </button>
          </div>

          {/* ROW 1B: ONE-SIGHT ANIMATED 5-STAGE DEAL PIPELINE FUNNEL */}
          <AdminDealPipelineFunnel
            steps={[
              {
                key: "NOT_ASSIGNED",
                label: "Queued",
                sublabel: "Unassigned",
                count: analytics.notAssigned,
                pctOfTotal: pct(analytics.notAssigned),
                monthlyValue: cases
                  .filter((c) => c.stage === "NOT_ASSIGNED")
                  .reduce((s, c) => s + c.currentRent, 0),
                colorHex: "#6B7280",
                onClick: () => {
                  onChangeStageFilter("NOT_ASSIGNED");
                  onChangeSubView("cases");
                },
              },
              {
                key: "ASSIGNED",
                label: "Assigned",
                sublabel: "48h SLA Window",
                count: analytics.assigned,
                pctOfTotal: pct(analytics.assigned),
                monthlyValue: cases
                  .filter((c) => c.stage === "ASSIGNED")
                  .reduce((s, c) => s + c.currentRent, 0),
                colorHex: "#F59E0B",
                onClick: () => {
                  onChangeStageFilter("ASSIGNED");
                  onChangeSubView("cases");
                },
              },
              {
                key: "IN_DISCUSSION",
                label: "Discussing",
                sublabel: "7–8d SLA Close",
                count: analytics.inDiscussion,
                pctOfTotal: pct(analytics.inDiscussion),
                monthlyValue: cases
                  .filter((c) => c.stage === "IN_DISCUSSION")
                  .reduce((s, c) => s + c.currentRent, 0),
                colorHex: "#FF5800",
                onClick: () => {
                  onChangeStageFilter("IN_DISCUSSION");
                  onChangeSubView("cases");
                },
              },
              {
                key: "APPROVED",
                label: "Approved",
                sublabel: `Avg ${analytics.avgApprovedPct}% Cut`,
                count: analytics.approved,
                pctOfTotal: pct(analytics.approved),
                monthlyValue: analytics.approvedRevisedRent,
                colorHex: "#059669",
                onClick: () => {
                  onChangeStageFilter("APPROVED");
                  onChangeSubView("cases");
                },
              },
              {
                key: "REJECTED",
                label: "Rejected",
                sublabel: "Closed / Declined",
                count: analytics.rejected,
                pctOfTotal: pct(analytics.rejected),
                monthlyValue: cases
                  .filter((c) => c.stage === "REJECTED")
                  .reduce((s, c) => s + c.currentRent, 0),
                colorHex: "#121214",
                onClick: () => {
                  onChangeStageFilter("REJECTED");
                  onChangeSubView("cases");
                },
              },
            ]}
          />

          {/* VENDOR ACCOUNTABILITY SCORECARD (EVERY VENDOR: ASSIGNED, COMPLETED, IN PROGRESS & HEAT) */}
          <div className="rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#121214]">
                  Vendor Performance &amp; SLA Queue Breakdown
                </h2>
                <p className="text-[11px] text-[#424242]">
                  Assigned, Completed, In Progress, This Month output &amp; 48h/7–8d SLA heat per vendor
                </p>
              </div>
              <span className="rounded-lg bg-[#FFF3ED] border border-[#FFAC80] text-[#C2410C] px-2.5 py-1 text-[10.5px] font-bold">
                SLA: 48h → Discussion | 7–8d → Close
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {slaAnalytics.vendorRows.map((v) => {
                const activePending = v.inProgress + v.pendingAssignAction;
                return (
                  <div
                    key={v.vendorId}
                    className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#121214] text-[#FFAC80] flex items-center justify-center text-[11px] font-extrabold shrink-0">
                          {v.vendorName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#121214] truncate">
                            {v.vendorName}
                          </div>
                          <div className="text-[10px] text-[#424242] truncate">
                            This Month: {v.thisMonthCompleted}/{v.thisMonthTotal} done
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-extrabold text-[#FF5800] shrink-0">
                        ₹{v.monthlySaved.toLocaleString("en-IN")}/mo
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="rounded-lg bg-white border border-[#E5E7EB] p-1.5">
                        <div className="text-sm font-extrabold text-[#121214] tabular-nums">
                          {v.totalAssigned}
                        </div>
                        <div className="text-[9px] font-bold text-[#424242]">
                          Assigned
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#FFF3ED] border border-[#FFAC80]/60 p-1.5">
                        <div className="text-sm font-extrabold text-[#FF5800] tabular-nums">
                          {activePending}
                        </div>
                        <div className="text-[9px] font-bold text-[#C2410C]">
                          In Progress
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-1.5">
                        <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          {v.completed}
                        </div>
                        <div className="text-[9px] font-bold text-emerald-700">
                          Completed
                        </div>
                      </div>
                      <div
                        className={`rounded-lg border p-1.5 ${
                          v.criticalCount > 0
                            ? "bg-red-50 border-red-200 text-red-700"
                            : v.warmOrHotCount > 0
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-white border-[#E5E7EB] text-[#121214]"
                        }`}
                      >
                        <div className="text-sm font-extrabold tabular-nums">
                          {v.criticalCount > 0
                            ? `${v.criticalCount} Hot`
                            : v.warmOrHotCount > 0
                            ? `${v.warmOrHotCount} Warm`
                            : "OK"}
                        </div>
                        <div className="text-[9px] font-bold">SLA Heat</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ROW 2: VERTICAL COLUMN CHART (LEFT) + SMOOTH AREA TREND CHART (RIGHT) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-7">
              <VerticalRentColumnChart
                title="Before vs After / Target Rent"
                badgeText={`${cases.length} Portfolio Stores`}
                items={analytics.rentComparisonItems}
              />
            </div>

            <div className="xl:col-span-5">
              <SavingsTrendAreaChart
                title="Savings & Site Target Trajectory"
                badgeText={`${analytics.approved}/${analytics.total} Done`}
                points={cases.slice(0, 12).map((c) => {
                  const effRent = c.agreedRent ?? c.targetRent;
                  const diff = Math.max(0, c.currentRent - effRent);
                  return {
                    label: c.propertyCode.slice(-5),
                    value: diff,
                    formatted: `₹${diff.toLocaleString("en-IN")}`,
                  };
                })}
              />
            </div>
          </div>

          {/* ROW 2B: AUTO-CLASSIFIED TRACK COMPARISON + PER-VENDOR WORKLOAD + THIS MONTH */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-4">
              <TrackComparisonCard
                negotiation={analytics.negTrackStats}
                renewal={analytics.renTrackStats}
                onFilterTrack={(track) => {
                  setTrackFilter(track);
                  onChangeStageFilter("ALL");
                  onChangeSubView("cases");
                }}
              />
            </div>

            <div className="xl:col-span-4">
              <VendorWorkloadChart
                title="Vendor Assigned vs Active vs Done"
                vendorRows={slaAnalytics.vendorRows}
              />
            </div>

            <div className="xl:col-span-4">
              <MonthlySitesCompletionChart
                title="This Month Total vs Completed"
                cohorts={slaAnalytics.monthlyCohorts}
              />
            </div>
          </div>

          {/* ROW 3: MONTHLY RENT COMPOSITION + STAGE DONUT + GEOGRAPHY LEADERBOARD */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
            <StageDonutChart
              title="Monthly Rent Portfolio Mix"
              subtitle={`Total Billed Service Fees: ₹${analytics.totalBilled.toLocaleString("en-IN")}`}
              badgeText="Monthly ₹ Split"
              centerValue={`₹${Math.round(analytics.monthlySavings / 1000)}k`}
              centerLabel="Actual Saved/mo"
              segments={[
                {
                  label: "Monthly Savings Secured",
                  value: analytics.monthlySavings,
                  displayValue: `₹${analytics.monthlySavings.toLocaleString("en-IN")}`,
                  color: "#FF5800",
                },
                {
                  label: "Approved Revised Rent",
                  value: analytics.approvedRevisedRent,
                  displayValue: `₹${analytics.approvedRevisedRent.toLocaleString("en-IN")}`,
                  color: "#121214",
                },
                {
                  label: "Active / Pending Base Rent",
                  value: analytics.pendingPoolRent,
                  displayValue: `₹${analytics.pendingPoolRent.toLocaleString("en-IN")}`,
                  color: "#FFAC80",
                },
              ]}
            />

            <StageDonutChart
              title="Site Stages Breakdown"
              badgeText={`${clients.length} Clients`}
              centerValue={`${analytics.approved}/${analytics.total}`}
              centerLabel="Sites Done"
              segments={[
                {
                  label: "Approved (Done)",
                  value: analytics.approved,
                  color: "#121214",
                  onClick: () => {
                    onChangeStageFilter("APPROVED");
                    onChangeSubView("cases");
                  },
                },
                {
                  label: "In Discussion",
                  value: analytics.inDiscussion,
                  color: "#FF5800",
                  onClick: () => {
                    onChangeStageFilter("IN_DISCUSSION");
                    onChangeSubView("cases");
                  },
                },
                {
                  label: "Assigned",
                  value: analytics.assigned,
                  color: "#FFAC80",
                  onClick: () => {
                    onChangeStageFilter("ASSIGNED");
                    onChangeSubView("cases");
                  },
                },
                {
                  label: "Not Assigned",
                  value: analytics.notAssigned,
                  color: "#D1D5DB",
                  onClick: () => {
                    onChangeStageFilter("NOT_ASSIGNED");
                    onChangeSubView("cases");
                  },
                },
                {
                  label: "Rejected",
                  value: analytics.rejected,
                  color: "#424242",
                  onClick: () => {
                    onChangeStageFilter("REJECTED");
                    onChangeSubView("cases");
                  },
                },
              ]}
            />

            <HorizontalMetricChart
              title="State / Region Rent Exposure"
              subtitle="Top geographies by monthly lease rent base"
              items={analytics.statePortfolioTop.map((st, idx) => ({
                label: `${st.state} (${st.count} sites)`,
                value: st.beforeRent,
                formattedValue: `₹${st.beforeRent.toLocaleString("en-IN")}/mo`,
                color: idx === 0 ? "#FF5800" : idx === 1 ? "#121214" : "#FFAC80",
              }))}
            />
          </div>

          {/* ROW 3B: ADMIN LIVE SLA HEATMAP (48H DISCUSSION & 7-8D CLOSURE) */}
          <AdminSlaHeatmap
            slaItems={slaAnalytics.slaItems}
            onSendSlaEmails={handleDispatchSlaEmails}
            sendingSlaEmails={sendingSlaEmails}
            slaEmailStatus={slaEmailStatus}
            onInspectSite={(caseId) => {
              const target = cases.find((c) => c.id === caseId);
              if (target) openInspect(target);
            }}
          />

          {/* ROW 4: TWO EQUAL COMPACT TABLES (CLIENT ACCOUNTS & SITES / PENDING AGREEMENTS) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-extrabold text-[#121214]">
                    Client Accounts ({clients.length}) &amp; Site Ownership
                  </h2>
                  <button
                    onClick={() => onChangeSubView("cases")}
                    className="text-xs font-bold text-[#FF5800] hover:underline"
                  >
                    View all
                  </button>
                </div>

                <div className="divide-y divide-[#F4F5F7]">
                  {analytics.clientSummaries.map((cs) => (
                    <div
                      key={cs.client.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#121214] text-[#FFAC80] flex items-center justify-center text-[11px] font-bold shrink-0">
                          {cs.client.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-[#121214] truncate">
                            {cs.client.name}
                          </div>
                          <div className="text-[11px] text-[#424242] truncate">
                            {cs.siteCount} sites • ₹
                            {cs.totalRent.toLocaleString("en-IN")}/mo
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="rounded bg-[#FFF3EC] text-[#FF5800] px-2 py-0.5 text-[10px] font-bold">
                          {cs.approvedCount} Done
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setClientFilter(cs.client.id);
                            onChangeSubView("cases");
                          }}
                          className="text-[11px] font-bold text-[#FF5800] hover:underline"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-extrabold text-[#121214]">
                    Pending Agreements &amp; Latest Sites
                  </h2>
                  <button
                    onClick={() => onChangeSubView("agreements")}
                    className="text-xs font-bold text-[#FF5800] hover:underline"
                  >
                    View all
                  </button>
                </div>

                <div className="divide-y divide-[#F4F5F7]">
                  {analytics.priorityAgreementCases.map((c) => {
                    const tTheme = getCaseTrackTheme(c.caseTrack);
                    return (
                    <div
                      key={c.id}
                      className={`py-2.5 pl-2.5 ${tTheme.borderClass} flex items-center justify-between gap-3 text-xs`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="font-mono font-bold"
                            style={{ color: tTheme.hex }}
                          >
                            {c.propertyCode}
                          </span>
                          <span className="font-bold text-[#121214] truncate">
                            {c.clientName}
                          </span>
                          <CaseTrackBadge
                            track={c.caseTrack}
                            daysToExpiry={c.daysToExpiry}
                          />
                        </div>
                        <div className="text-[11px] text-[#424242] mt-0.5 truncate">
                          {c.clientAccount?.name || "Admin Direct"} •{" "}
                          {c.assignedNegotiator} • ₹
                          {c.currentRent.toLocaleString("en-IN")}/mo
                        </div>
                      </div>

                      {c.stage === "APPROVED" ? (
                        <button
                          type="button"
                          onClick={() => setAgreementModalCase(c)}
                          className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider shrink-0"
                        >
                          {c.agreementStatus === "PENDING_ADMIN"
                            ? "Approve"
                            : "Agreement"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openInspect(c)}
                          className="rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider shrink-0 transition"
                        >
                          Inspect
                        </button>
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ==================== 2. MASTER STORES TABLE (ALL FIELDS + CLIENT COLUMN) ==================== */}
      {subView === "cases" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#52525B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => onChangeGlobalSearch(e.target.value)}
                placeholder="Search Store ID, Store Name, Client, Landlord, Vendor..."
                className="w-full pl-10 pr-3 py-2 rounded-xl text-xs bg-[#F3F4F6] border border-[#E5E7EB] text-[#18181B] placeholder-[#52525B]/70 focus:outline-none focus:border-[#F15A24] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-[#F3F4F6] border border-[#E5E7EB] font-semibold text-[#18181B]"
              >
                <option value="ALL">All Clients ({clients.length})</option>
                {clients.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    Client: {cl.name}
                  </option>
                ))}
                <option value="ADMIN_DIRECT">Admin Direct (No Client)</option>
              </select>

              <select
                value={stageFilter}
                onChange={(e) => onChangeStageFilter(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-[#F3F4F6] border border-[#E5E7EB] font-semibold text-[#18181B]"
              >
                <option value="ALL">All 5 Stages ({cases.length})</option>
                <option value="NOT_ASSIGNED">Not Assigned ({analytics.notAssigned})</option>
                <option value="ASSIGNED">Assigned ({analytics.assigned})</option>
                <option value="IN_DISCUSSION">In Discussion ({analytics.inDiscussion})</option>
                <option value="REJECTED">Rejected ({analytics.rejected})</option>
                <option value="APPROVED">Approved ({analytics.approved})</option>
              </select>

              <select
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-[#F3F4F6] border border-[#E5E7EB] font-semibold text-[#18181B]"
              >
                <option value="ALL">All Tracks (Auto)</option>
                <option value="RENT_NEGOTIATION">
                  Rent Negotiation ({cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION").length})
                </option>
                <option value="LEASE_RENEWAL">
                  Lease Renewal ({cases.filter((c) => c.caseTrack === "LEASE_RENEWAL").length})
                </option>
              </select>

              <button
                onClick={() => setShowAddModal(true)}
                className="rounded-xl px-3.5 py-2 text-xs font-bold bg-[#F15A24] hover:bg-[#D94D1A] text-white inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add Store
              </button>

              <button
                onClick={handleExportReport}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold bg-[#F3F4F6] border border-[#E5E7EB] hover:bg-[#E5E7EB] text-[#18181B] inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-[#F15A24]" />
                Export Excel
              </button>

              <a
                href="/api/cases/summary-pdf"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl px-3.5 py-2 text-xs font-semibold bg-[#121214] hover:bg-[#FF5800] text-white inline-flex items-center gap-1.5 transition"
              >
                <FileText className="w-4 h-4" />
                Summary PDF
              </a>
            </div>
          </div>

          {filteredCases.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-10 text-center text-sm text-[#52525B]">
              No stores found for this filter. Upload an Excel sheet, change filter, or click Add Store.
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F3F4F6] border-b border-[#E5E7EB] text-[11px] uppercase tracking-wider text-[#52525B]">
                  <tr>
                    <th className="py-3.5 px-4">Site / Store</th>
                    <th className="py-3.5 px-4">Client</th>
                    <th className="py-3.5 px-4">Short & Full Address</th>
                    <th className="py-3.5 px-4">Rent & Approved %</th>
                    <th className="py-3.5 px-4">Assign Vendor & Access</th>
                    <th className="py-3.5 px-4">Stage & Description</th>
                    <th className="py-3.5 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredCases.map((c) => {
                    const tTheme = getCaseTrackTheme(c.caseTrack);
                    return (
                    <tr
                      key={c.id}
                      className={`hover:bg-[#F9FAFB] transition-colors ${tTheme.borderClass}`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="font-mono text-xs font-bold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: tTheme.softHex,
                              color: tTheme.hex,
                            }}
                          >
                            {c.propertyCode}
                          </span>
                          <CaseTrackBadge
                            track={c.caseTrack}
                            daysToExpiry={c.daysToExpiry}
                          />
                        </div>
                        <div className="font-bold text-[#18181B] mt-0.5">
                          {c.clientName}
                        </div>
                        <div className="text-xs text-[#52525B]">
                          Landlord: {c.landlordName || "—"}
                        </div>
                        <div className="text-[11px] font-mono text-gray-500">
                          Store: {c.storePhone || "—"} | LL: {c.landlordPhone || "—"}
                        </div>
                        <div className="text-[10px] font-mono text-gray-500 space-y-0.5 mt-0.5">
                          <div>
                            Live: {c.liveDate || "—"}
                            {c.leaseEndDate ? ` → Ends: ${c.leaseEndDate}` : ""}
                          </div>
                          <div>Portal Assigned: {fmtDate(c.createdAt)}</div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[165px]">
                        {c.clientAccount ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center rounded-md bg-[#FFF4EE] border border-[#FED7C3] text-[#C2410C] px-2.5 py-0.5 text-xs font-bold">
                              {c.clientAccount.name}
                            </span>
                            <div className="text-[11px] text-[#52525B]">
                              {c.clientAccount.email}
                            </div>
                            {c.clientAccount.cin && (
                              <div className="text-[10px] font-mono text-gray-400">
                                CIN: {c.clientAccount.cin}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-[#F3F4F6] text-[#52525B] px-2.5 py-0.5 text-xs font-semibold">
                            Admin Direct
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[210px] text-xs">
                        <div className="font-bold text-[#18181B]">{c.area}</div>
                        <div className="text-[#52525B] line-clamp-2 mt-0.5">
                          {c.propertyAddress}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 tabular-nums text-xs">
                        <div className="text-[#18181B] font-semibold">
                          Existing: ₹{c.currentRent.toLocaleString("en-IN")}
                        </div>
                        {c.caseTrack === "LEASE_RENEWAL" &&
                          c.proposedRent &&
                          c.proposedRent > c.currentRent && (
                            <div className="text-[11px] font-bold text-indigo-700 mt-0.5">
                              LL Proposed: ₹{c.proposedRent.toLocaleString("en-IN")}
                            </div>
                          )}
                        {c.agreedRent ? (
                          (() => {
                            const effBaseline = getEffectiveSavingsBaseline(c);
                            const hasProposedSaving =
                              c.caseTrack === "LEASE_RENEWAL" &&
                              c.proposedRent &&
                              c.proposedRent > c.currentRent &&
                              c.agreedRent < c.proposedRent;
                            const isEscalatedRenewal =
                              !hasProposedSaving && c.agreedRent > c.currentRent;
                            const isFlatRenewal =
                              !hasProposedSaving && c.agreedRent === c.currentRent;
                            const escalationPct =
                              c.currentRent > 0
                                ? Number(
                                    (
                                      ((c.agreedRent - c.currentRent) / c.currentRent) *
                                      100
                                    ).toFixed(1)
                                  )
                                : 0;
                            const savedPct =
                              effBaseline > 0
                                ? Number(
                                    (
                                      ((effBaseline - c.agreedRent) / effBaseline) *
                                      100
                                    ).toFixed(1)
                                  )
                                : 0;
                            return (
                              <div
                                className={`font-extrabold mt-0.5 ${
                                  c.stage === "APPROVED"
                                    ? isEscalatedRenewal
                                      ? "text-amber-700"
                                      : "text-emerald-700"
                                    : c.stage === "REJECTED"
                                    ? "text-red-700"
                                    : "text-[#FF5800]"
                                }`}
                              >
                                {isEscalatedRenewal
                                  ? "Renewed"
                                  : c.stage === "APPROVED"
                                  ? "Approved"
                                  : c.stage === "REJECTED"
                                  ? "Final Offer"
                                  : "Negotiating"}
                                : ₹{c.agreedRent.toLocaleString("en-IN")}
                                <span
                                  className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] ${
                                    isEscalatedRenewal
                                      ? "bg-amber-100 text-amber-800"
                                      : c.stage === "APPROVED"
                                      ? "bg-emerald-100"
                                      : c.stage === "REJECTED"
                                      ? "bg-red-100"
                                      : "bg-[#FFF3ED]"
                                  }`}
                                >
                                  {isEscalatedRenewal
                                    ? `+${escalationPct}% Escalation`
                                    : isFlatRenewal
                                    ? "0% Flat Renewal"
                                    : `${savedPct}%`}
                                </span>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="text-gray-400">Not finalized</div>
                        )}
                        <div className="text-[10px] font-bold text-[#121214] mt-0.5">
                          {c.agreedRent &&
                          c.agreedRent > c.currentRent &&
                          !(
                            c.caseTrack === "LEASE_RENEWAL" &&
                            c.proposedRent &&
                            c.proposedRent > c.agreedRent
                          ) ? (
                            <span className="text-amber-700">
                              Renewal Term ({c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 60}m): +₹
                              {(c.agreedRent - c.currentRent).toLocaleString("en-IN")}/mo hike
                            </span>
                          ) : (
                            <>
                              Lease Left ({c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36}m): ₹
                              {(
                                (c.stage === "APPROVED"
                                  ? c.savings?.remainingLeaseSavings
                                  : c.savings?.projectedRemainingLeaseSavings) ??
                                Math.max(
                                  0,
                                  getEffectiveSavingsBaseline(c) -
                                    (c.stage === "APPROVED" && c.agreedRent
                                      ? c.agreedRent
                                      : c.targetRent)
                                ) * (c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36)
                              ).toLocaleString("en-IN")}
                            </>
                          )}
                        </div>
                        {c.stage === "APPROVED" && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            Appr: {fmtDate(c.approvedAt)} • From:{" "}
                            {c.revisedRentEffectiveDate ||
                              c.agreementEffectiveDate ||
                              "Immediate"}
                          </div>
                        )}
                        {c.stage === "REJECTED" && (
                          <div className="text-[10px] font-semibold text-red-700">
                            Closed: {fmtDate(c.rejectedAt)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 space-y-1.5">
                        <select
                          value={c.assignedVendorId}
                          onChange={(e) =>
                            handleVendorAssign(c.id, e.target.value)
                          }
                          className="w-full text-xs font-semibold rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1.5 text-[#18181B]"
                        >
                          <option value="">— Unassigned —</option>
                          {vendors.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                        <div className="text-[10px] font-mono text-gray-500">
                          Vendor Assigned: {fmtDate(c.vendorAssignedAt)}
                        </div>
                        <div className="flex items-center gap-1">
                          <VendorAccessBadge status={c.vendorAccessStatus} />
                          <button
                            onClick={() => handleAccessChange(c.id, "ACTIVE")}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                              c.vendorAccessStatus === "ACTIVE"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-[#18181B] border-[#E5E7EB]"
                            }`}
                          >
                            <PlayCircle className="w-3 h-3 inline mr-0.5" />
                            Activate
                          </button>
                          <button
                            onClick={() => handleAccessChange(c.id, "PAUSED")}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                              c.vendorAccessStatus === "PAUSED"
                                ? "bg-amber-500 text-white border-amber-500"
                                : "bg-white text-[#18181B] border-[#E5E7EB]"
                            }`}
                          >
                            <PauseCircle className="w-3 h-3 inline mr-0.5" />
                            Pause
                          </button>
                          <button
                            onClick={() => handleAccessChange(c.id, "LOCKED")}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                              c.vendorAccessStatus === "LOCKED"
                                ? "bg-[#18181B] text-white border-[#18181B]"
                                : "bg-white text-[#18181B] border-[#E5E7EB]"
                            }`}
                          >
                            <Lock className="w-3 h-3 inline mr-0.5" />
                            Lock
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[200px] space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          <StatusBadge stage={c.stage} />
                          <AgreementStatusBadge status={c.agreementStatus} />
                        </div>
                        {(c.description || c.declineReason || c.notes) && (
                          <div className="text-[11px] text-[#52525B] line-clamp-2">
                            {c.description || c.declineReason || c.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailCase(c)}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-bold bg-[#FFF3ED] hover:bg-[#FF5800] text-[#C2410C] hover:text-white border border-[#FFAC80] transition inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Full Page
                          </button>
                          <button
                            onClick={() => openInspect(c)}
                            className="rounded-lg px-3 py-1.5 text-xs font-bold bg-[#18181B] hover:bg-[#F15A24] text-white transition"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title={`Delete ${c.propertyCode}`}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-bold bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 transition inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== 2B. AGREEMENTS & ADDENDUMS ==================== */}
      {subView === "agreements" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[#18181B] text-white p-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFD8C7]">
                  Pending Admin Approval
                </div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums">
                  {cases.filter((c) => c.agreementStatus === "PENDING_ADMIN").length}
                </div>
              </div>
              <Clock className="w-7 h-7 text-[#F15A24]" />
            </div>

            <div className="rounded-2xl bg-emerald-600 text-white p-4 flex items-center justify-between shadow-sm">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                  Approved &amp; Sent (Email + Portal)
                </div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums">
                  {cases.filter((c) => c.agreementStatus === "APPROVED_SENT" || c.agreementStatus === "EXECUTED").length}
                </div>
              </div>
              <FileCheck2 className="w-7 h-7 text-white" />
            </div>

            <div className="rounded-2xl bg-white border border-[#D1D5DB] p-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                  Approved Sites Awaiting Draft
                </div>
                <div className="text-2xl font-extrabold text-[#18181B] mt-1 tabular-nums">
                  {
                    cases.filter(
                      (c) => c.stage === "APPROVED" && c.agreementStatus === "NONE"
                    ).length
                  }
                </div>
              </div>
              <Send className="w-7 h-7 text-[#F15A24]" />
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#D1D5DB] overflow-hidden">
            <div className="bg-[#18181B] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold">
                  Legal Agreements &amp; Rent Reduction Addendums
                </h2>
                <p className="text-[11px] text-white/75">
                  Vendor-drafted agreements appear here for Admin verification, dispatch &amp; PDF generation.
                </p>
              </div>
            </div>

            {cases.filter(
              (c) => c.stage === "APPROVED" || c.caseTrack === "LEASE_RENEWAL"
            ).length === 0 ? (
              <div className="p-8 text-center text-xs text-[#52525B]">
                No stores have reached the Approved or Renewal stage yet. Approve a site or pick a Lease Renewal site to prepare its Agreement / Addendum.
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {cases
                  .filter(
                    (c) =>
                      c.stage === "APPROVED" || c.caseTrack === "LEASE_RENEWAL"
                  )
                  .sort((a, b) => {
                    const rank = (x: NegotiationCase) =>
                      x.agreementStatus === "PENDING_ADMIN"
                        ? 0
                        : x.agreementStatus === "SENT_TO_CLIENT"
                        ? 1
                        : x.stage === "APPROVED"
                        ? 2
                        : 3;
                    return rank(a) - rank(b);
                  })
                  .map((c) => {
                    const isSiteApproved =
                      c.stage === "APPROVED" ||
                      c.agreementStatus === "APPROVED_SENT" ||
                      c.agreementStatus === "EXECUTED" ||
                      c.agreementStatus === "CLIENT_APPROVED";
                    return (
                    <div
                      key={c.id}
                      className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition ${
                        isSiteApproved
                          ? "bg-gradient-to-r from-emerald-50/90 via-emerald-50/35 to-white border-l-4 border-l-emerald-600 hover:from-emerald-100/70"
                          : "hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md ${
                              isSiteApproved
                                ? "bg-emerald-600 text-white"
                                : "bg-[#FFF3ED] text-[#F15A24]"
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
                          <CaseTrackBadge
                            track={c.caseTrack}
                            daysToExpiry={c.daysToExpiry}
                          />
                          <AgreementStatusBadge status={c.agreementStatus} />
                          {c.clientAccount && (
                            <span className="rounded bg-[#FFF4EE] border border-[#FED7C3] px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">
                              Client: {c.clientAccount.name}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-extrabold text-[#18181B]">
                          {c.agreementTitle || c.clientName}
                        </div>
                        <div className="text-xs text-[#52525B]">
                          Before ₹{c.currentRent.toLocaleString("en-IN")}/mo →{" "}
                          {(() => {
                            const effRent = c.agreedRent ?? c.targetRent;
                            if (effRent > c.currentRent) {
                              const incPct = (((effRent - c.currentRent) / Math.max(c.currentRent, 1)) * 100).toFixed(1);
                              return (
                                <strong className="text-amber-700">
                                  Renewed ₹{effRent.toLocaleString("en-IN")}/mo (+{incPct}% escalation)
                                </strong>
                              );
                            }
                            return (
                              <strong className={isSiteApproved ? "text-emerald-700" : "text-[#18181B]"}>
                                Approved ₹{effRent.toLocaleString("en-IN")}/mo ({c.approvedPercent ?? 0}% saved)
                              </strong>
                            );
                          })()}{" "}
                          • Drafted by: {c.agreementDraftedBy || c.assignedNegotiator}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {c.agreementStatus !== "NONE" && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPdfPreviewUrl(`/api/cases/${c.id}/agreement/pdf`)}
                              className="rounded-xl bg-[#FFF3ED] hover:bg-[#FF5800] border border-[#FFAC80] text-[#C2410C] hover:text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Preview PDF
                            </button>
                            <a
                              href={`/api/cases/${c.id}/agreement/pdf?download=1`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] border border-[#D1D5DB] text-[#18181B] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#F15A24]" />
                              Legal PDF
                            </a>
                            <a
                              href={`/api/cases/${c.id}/agreement/docx`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5 text-blue-600" />
                              Word (.docx)
                            </a>
                          </>
                        )}
                        <button
                          onClick={() => setAgreementModalCase(c)}
                          className={`rounded-xl px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 text-white ${
                            c.agreementStatus === "PENDING_ADMIN"
                              ? "bg-[#059669] hover:bg-emerald-700"
                              : "bg-[#F15A24] hover:bg-[#DC4B17]"
                          }`}
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          {c.agreementStatus === "PENDING_ADMIN"
                            ? "Review, Approve & Send"
                            : c.agreementStatus === "APPROVED_SENT"
                            ? "View / Resend"
                            : "Prepare Agreement"}
                        </button>
                      </div>
                    </div>
                  );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 3. EXCEL HUB ==================== */}
      {subView === "excel" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl bg-white border-2 border-dashed border-[#D1D5DB] hover:border-[#F15A24] p-8 text-center flex flex-col items-center justify-center transition">
              <div className="w-12 h-12 rounded-xl bg-[#FFF4EE] text-[#F15A24] flex items-center justify-center mb-3">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-extrabold text-[#18181B]">
                Upload Store Excel Sheet
              </h2>
              <p className="text-xs text-[#52525B] max-w-lg mt-1">
                Required columns: <strong>Store ID</strong>,{" "}
                <strong>Store Name</strong>, <strong>Landlord Name</strong>,{" "}
                <strong>Short Address</strong>,{" "}
                <strong>Full Complete Address</strong>,{" "}
                <strong>Store Contact No</strong>,{" "}
                <strong>Landlord Contact No</strong>,{" "}
                <strong>Existing Rent</strong>, and <strong>Live Date</strong>.{" "}
                Optional: <strong>Client</strong> (e.g. Davaindia).
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white px-5 py-2.5 text-sm font-bold inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  Select Excel File
                </button>
                <button
                  onClick={handleDownloadSampleExcel}
                  className="rounded-xl bg-[#F3F4F6] border border-[#E5E7EB] hover:bg-[#E5E7EB] text-[#18181B] px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4 text-[#F15A24]" />
                  Sample .XLSX Template
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-[#F15A24] border border-[#D94D1A] p-6 text-white flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/85">
                  Admin Export
                </span>
                <h3 className="text-xl font-extrabold mt-1">
                  Export Complete Store & Negotiation Report
                </h3>
                <p className="text-xs text-white/90 mt-2">
                  Exports all store fields, Client Company, Vendor assignment,
                  5-stage status, Approved Amount, % Approved, Description, and Call Logs.
                </p>
              </div>
              <button
                onClick={handleExportReport}
                className="mt-5 rounded-xl bg-white text-[#18181B] hover:bg-[#F3F4F6] px-4 py-2.5 text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-[#F15A24]" />
                Export {cases.length} Stores (.XLSX)
              </button>
            </div>
          </div>

          {previewRows.length > 0 && (
            <div className="rounded-2xl bg-white border-2 border-[#F15A24] p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#F15A24]">
                    Excel Preview Ready
                  </span>
                  <h2 className="text-lg font-bold text-[#18181B]">
                    {uploadFileName} ({previewRows.length} stores)
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={importClientId}
                    onChange={(e) => setImportClientId(e.target.value)}
                    className="rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-bold bg-[#F3F4F6] text-[#18181B]"
                  >
                    <option value="">Client from Sheet / Admin Direct</option>
                    {clients.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        Assign Client: {cl.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={initialAccess}
                    onChange={(e) =>
                      setInitialAccess(e.target.value as VendorAccessStatus)
                    }
                    className="rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-bold bg-[#F3F4F6] text-[#18181B]"
                  >
                    <option value="LOCKED">Locked (Admin activates later)</option>
                    <option value="ACTIVE">Active Immediately (if assigned)</option>
                  </select>

                  <button
                    onClick={() => setPreviewRows([])}
                    className="px-3 py-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={importing}
                    onClick={handleConfirmImport}
                    className="rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white px-4 py-2 text-xs font-bold"
                  >
                    {importing
                      ? "Loading to DB..."
                      : `Load ${previewRows.length} Stores to Database`}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-72 border border-[#E5E7EB] rounded-xl bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F3F4F6] text-[#52525B] uppercase">
                    <tr>
                      <th className="p-2.5">Store ID</th>
                      <th className="p-2.5">Store Name</th>
                      <th className="p-2.5">Client</th>
                      <th className="p-2.5">Landlord</th>
                      <th className="p-2.5">Short Address</th>
                      <th className="p-2.5">Store Ph / LL Ph</th>
                      <th className="p-2.5">Existing Rent</th>
                      <th className="p-2.5">Live Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {previewRows.map((r, i) => {
                      const overrideClient = clients.find((cl) => cl.id === importClientId);
                      return (
                        <tr key={i} className="hover:bg-[#F9FAFB]">
                          <td className="p-2.5 font-mono font-semibold text-[#F15A24]">
                            {r.propertyCode}
                          </td>
                          <td className="p-2.5 font-medium text-[#18181B]">
                            {r.clientName}
                          </td>
                          <td className="p-2.5 font-semibold text-[#18181B]">
                            {overrideClient?.name || r.clientCompany || r.clientEmail || "Admin Direct"}
                          </td>
                          <td className="p-2.5">{r.landlordName || "—"}</td>
                          <td className="p-2.5">{r.area}</td>
                          <td className="p-2.5 font-mono">
                            {r.storePhone || "—"} / {r.landlordPhone || "—"}
                          </td>
                          <td className="p-2.5 tabular-nums font-bold">
                            ₹{r.currentRent.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2.5 font-mono">{r.liveDate || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. CALL LOGS (INCOMING / OUTGOING / ATTENDED / TALK TIME) ==================== */}
      {subView === "calls" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5">
              <div className="text-xs font-bold uppercase text-[#52525B] flex items-center gap-1.5">
                <PhoneIncoming className="w-3.5 h-3.5 text-[#F15A24]" />
                Incoming Calls
              </div>
              <div className="text-3xl font-extrabold text-[#18181B] mt-1 tabular-nums">
                {analytics.incomingCalls}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5">
              <div className="text-xs font-bold uppercase text-[#52525B] flex items-center gap-1.5">
                <PhoneOutgoing className="w-3.5 h-3.5 text-[#52525B]" />
                Outgoing Calls
              </div>
              <div className="text-3xl font-extrabold text-[#18181B] mt-1 tabular-nums">
                {analytics.outgoingCalls}
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5">
              <div className="text-xs font-bold uppercase text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Attended (Talk Time)
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                {analytics.receivedCalls}{" "}
                <span className="text-sm font-mono">
                  ({formatDuration(analytics.totalTalkSec)})
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-red-50 border border-red-200 p-5">
              <div className="text-xs font-bold uppercase text-red-700 flex items-center gap-1.5">
                <PhoneMissed className="w-3.5 h-3.5" />
                Not Attended
              </div>
              <div className="text-3xl font-extrabold text-red-700 mt-1 tabular-nums">
                {analytics.notReceivedCalls}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-x-auto">
            {analytics.allCalls.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#52525B]">
                No vendor phone calls synced or logged yet.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F3F4F6] text-[11px] uppercase text-[#52525B] border-b border-[#E5E7EB]">
                  <tr>
                    <th className="py-3 px-4">Store &amp; Area</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4">Phone Number</th>
                    <th className="py-3 px-4">Direction &amp; Outcome</th>
                    <th className="py-3 px-4">Talk Time</th>
                    <th className="py-3 px-4">Discussion</th>
                    <th className="py-3 px-4">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-xs">
                  {analytics.allCalls.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-[#F15A24]">
                          {l.propertyCode}
                        </span>
                        <div className="font-semibold text-[#18181B]">
                          {l.clientName} ({l.area})
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#18181B]">
                        {l.vendorName}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-[#18181B]">
                          {l.phoneNumber}
                        </div>
                        <div className="text-[10px] uppercase font-bold text-gray-400">
                          Vendor Call Log
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              l.direction === "INCOMING"
                                ? "bg-orange-100 text-[#C2410C]"
                                : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {l.direction}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              l.outcome === "ATTENDED"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {l.outcome.replace("_", " ")}
                          </span>
                          {l.resultingStage && (
                            <StatusBadge stage={l.resultingStage} />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#18181B]">
                        {l.outcome === "ATTENDED"
                          ? formatDuration(l.durationSeconds)
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-[#52525B] max-w-[240px]">
                        {l.notes || "—"}
                      </td>
                      <td className="py-3 px-4 font-mono text-gray-500">
                        {new Date(l.startedAt).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ==================== 5B. GLOBAL AUDIT LOGS ==================== */}
      {subView === "audit" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-[#18181B] flex items-center gap-2">
                <Activity className="w-5 h-5 text-[#F15A24]" />
                System &amp; Call Audit Logs ({analytics.allAuditLogs.length})
              </h2>
              <p className="text-xs text-[#52525B] mt-0.5">
                Immutable chronological feed of all store uploads, vendor
                assignments, store status updates, phone call logs, and
                invoices.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
            {analytics.allAuditLogs.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#52525B]">
                No audit events recorded yet.
              </div>
            ) : (
              analytics.allAuditLogs.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-[#F9FAFB] transition"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#F15A24]">
                        {a.propertyCode}
                      </span>
                      <span className="rounded-full bg-[#F3F4F6] px-2.5 py-0.5 font-bold text-[#18181B] text-[10px]">
                        {a.action}
                      </span>
                      <span className="font-semibold text-[#52525B]">
                        by {a.actor}
                      </span>
                    </div>
                    <div className="text-[#18181B]">{a.detail}</div>
                  </div>
                  <span className="font-mono text-[11px] text-gray-500 shrink-0">
                    {new Date(a.timestamp).toLocaleString("en-IN")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== 7. CLIENTS DIRECTORY & PORTFOLIO ==================== */}
      {subView === "clients" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                Enterprise Client Management ({clients.length} Organizations)
              </div>
              <h2 className="text-base font-extrabold mt-0.5">Client Organizations &amp; Portfolio Impact</h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeSubView("users")}
              className="rounded-xl bg-[#FF5800] text-white px-3.5 py-2 text-xs font-bold"
            >
              Manage Client Logins
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {clients.map((cl) => {
              const clientCases = cases.filter(
                (c) => c.clientAccount?.id === cl.id
              );
              const clApproved = clientCases.filter((c) => c.stage === "APPROVED");
              const clSaving = clApproved.reduce(
                (s, c) => s + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
                0
              );
              return (
                <div
                  key={cl.id}
                  className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#FF5800]">
                        {cl.city || "Corporate Client"}
                      </span>
                      <h3 className="text-sm font-extrabold text-[#121214]">{cl.name}</h3>
                      <div className="text-[11px] font-mono text-gray-500">{cl.email}</div>
                    </div>
                    <span className="rounded-full bg-[#F4F5F7] px-2.5 py-0.5 text-[10px] font-bold">
                      {clientCases.length} Sites
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center bg-[#F8F9FA] rounded-xl p-2.5 text-[11px]">
                    <div>
                      <div className="text-gray-500">Under Disc.</div>
                      <div className="font-extrabold text-amber-700">
                        {clientCases.filter((c) => c.stage !== "APPROVED" && c.stage !== "REJECTED").length}
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500">Approved</div>
                      <div className="font-extrabold text-emerald-700">{clApproved.length}</div>
                    </div>
                    <div>
                      <div className="text-gray-500">Monthly Save</div>
                      <div className="font-extrabold text-[#FF5800]">
                        ₹{clSaving.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setClientFilter(cl.id);
                      onChangeSubView("cases");
                    }}
                    className="w-full rounded-xl bg-[#121214] hover:bg-[#FF5800] text-white py-2 text-xs font-bold transition"
                  >
                    Filter {cl.name} Sites →
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 8. DEDICATED LEASE RENEWAL & RENT NEGOTIATION WORKFLOWS ==================== */}
      {(subView === "lease-renewal" || subView === "rent-negotiation") && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                {subView === "lease-renewal"
                  ? "Lease Renewal Pipeline (Supports Unchanged Rent Renewals)"
                  : "Rent Reduction & Addendum Negotiation Pipeline"}
              </div>
              <h2 className="text-base font-extrabold mt-0.5">
                {subView === "lease-renewal"
                  ? "Lease Renewal Stores"
                  : "Rent Negotiation Stores"}
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                void exportPortfolioExcel({
                  cases,
                  bills,
                  vendors,
                  role: "ADMIN",
                  preset: subView === "lease-renewal" ? "LEASE_RENEWAL" : "RENT_NEGOTIATION",
                })
              }
              className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Track Excel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cases
              .filter((c) =>
                subView === "lease-renewal"
                  ? c.caseTrack === "LEASE_RENEWAL" || (typeof c.daysToExpiry === "number" && c.daysToExpiry <= 180)
                  : c.caseTrack === "RENT_NEGOTIATION"
              )
              .map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl bg-white border border-[#E5E7EB] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#FF5800]">
                        {c.propertyCode}
                      </span>
                      <StatusBadge stage={c.stage} />
                      <AgreementStatusBadge status={c.agreementStatus} />
                    </div>
                    <h3 className="text-sm font-extrabold text-[#121214]">{c.clientName}</h3>
                    <div className="text-[11px] text-[#424242]">
                      Portal Assigned: <strong>{formatDateIN(c.portalAssignedAt || c.createdAt)}</strong> • Rent: ₹{c.currentRent.toLocaleString("en-IN")} → ₹{(c.agreedRent ?? c.targetRent).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#F4F5F7]">
                    <button
                      type="button"
                      onClick={() => setDetailCase(c)}
                      className="rounded-lg bg-[#121214] text-white px-3 py-1.5 text-xs font-bold"
                    >
                      Open Site Details →
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgreementModalCase(c)}
                      className="rounded-lg bg-[#F4F5F7] text-[#121214] px-3 py-1.5 text-xs font-bold"
                    >
                      Draft / Review Deed
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ==================== 9. CLIENT APPROVALS QUEUE ==================== */}
      {subView === "approvals" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5">
            <h2 className="text-base font-extrabold text-[#121214]">
              Client Approval &amp; Document Execution Tracker
            </h2>
            <p className="text-xs text-[#424242] mt-0.5">
              Client-approved drafts must be formally marked Executed before realizing legal closure.
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E5E7EB] divide-y divide-[#F4F5F7]">
            {cases
              .filter((c) => c.agreementStatus !== "NONE")
              .map((c) => (
                <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#FF5800]">{c.propertyCode}</span>
                      <AgreementStatusBadge status={c.agreementStatus} />
                    </div>
                    <div className="text-sm font-bold text-[#121214] mt-0.5">{c.clientName}</div>
                    {c.agreementVersions?.[0]?.clientRemarks && (
                      <div className="text-[11px] text-amber-800 mt-0.5">
                        Remark: {c.agreementVersions[0].clientRemarks}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAgreementModalCase(c)}
                      className="rounded-xl bg-[#121214] text-white px-3.5 py-2 text-xs font-bold"
                    >
                      Manage Draft / Execute
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailCase(c)}
                      className="rounded-xl bg-[#F4F5F7] text-[#121214] px-3.5 py-2 text-xs font-bold"
                    >
                      Site Page
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ==================== 10. VENDOR MANAGEMENT & PERFORMANCE SCORECARD ==================== */}
      {subView === "vendors" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                Vendor Performance &amp; Reassignment Ledger
              </div>
              <h2 className="text-base font-extrabold mt-0.5">
                Field Vendors ({vendors.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                void exportPortfolioExcel({
                  cases,
                  bills,
                  vendors,
                  role: "ADMIN",
                  preset: "VENDOR_PERFORMANCE",
                })
              }
              className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Vendor Performance Excel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {slaAnalytics.vendorRows.map((v) => {
              const vCases = cases.filter((c) => c.assignedNegotiator === v.vendorName);
              const avgDays = (() => {
                const done = vCases.filter(
                  (c) => (c.stage === "APPROVED" || c.stage === "REJECTED") && c.vendorAssignedAt
                );
                if (!done.length) return "—";
                const days =
                  done.reduce((s, c) => {
                    const end = new Date(c.approvedAt || c.rejectedAt || c.updatedAt).getTime();
                    const start = new Date(c.vendorAssignedAt!).getTime();
                    return s + Math.max(0, (end - start) / 86400000);
                  }, 0) / done.length;
                return `${days.toFixed(1)}d`;
              })();
              return (
                <div
                  key={v.vendorName}
                  className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#121214]">{v.vendorName}</h3>
                    <span className="rounded-full bg-[#FFF3ED] text-[#FF5800] px-2.5 py-0.5 text-[10px] font-bold">
                      Avg: {avgDays}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center bg-[#F8F9FA] rounded-xl p-2.5 text-[11px]">
                    <div><div className="text-gray-500">Assigned</div><strong>{v.totalAssigned}</strong></div>
                    <div><div className="text-gray-500">Disc.</div><strong className="text-amber-700">{v.inProgress}</strong></div>
                    <div><div className="text-gray-500">Appr.</div><strong className="text-emerald-700">{v.completed}</strong></div>
                    <div><div className="text-gray-500">Rej.</div><strong className="text-red-600">{v.rejected}</strong></div>
                  </div>
                  <div className="text-xs font-bold text-[#121214]">
                    Monthly Saved: ₹{v.monthlySaved.toLocaleString("en-IN")}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 11. SAVINGS ANALYTICS MATRIX ==================== */}
      {subView === "savings" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#121214]">
                Enterprise Savings Analytics (Projected vs Approved vs Realized vs Billed)
              </h2>
              <p className="text-xs text-[#424242]">
                Computed by backend Savings Engine using confirmed Revised Rent Effective Dates with daily proration.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void exportPortfolioExcel({
                  cases,
                  bills,
                  vendors,
                  role: "ADMIN",
                  preset: "ACTUAL_SAVINGS",
                })
              }
              className="rounded-xl bg-[#121214] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#FFAC80]" />
              Export Savings Workbook
            </button>
          </div>
          <div className="rounded-2xl bg-white border border-[#E5E7EB] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-[10px] uppercase text-[#424242]">
                <tr>
                  <th className="py-2.5 px-3">Store ID &amp; Name</th>
                  <th className="py-2.5 px-3">Portal Assigned</th>
                  <th className="py-2.5 px-3">Existing</th>
                  <th className="py-2.5 px-3">Revised</th>
                  <th className="py-2.5 px-3">Monthly / Lease-Left Save</th>
                  <th className="py-2.5 px-3">Realized To-Date</th>
                  <th className="py-2.5 px-3">6-Mo Service Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F5F7]">
                {cases.map((c) => {
                  const sv = c.savings;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setDetailCase(c)}
                      className="hover:bg-[#FFF8F5] cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-bold">
                        <span className="font-mono text-[#FF5800] block">{c.propertyCode}</span>
                        {c.clientName}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {formatDateIN(c.portalAssignedAt || c.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">₹{c.currentRent.toLocaleString("en-IN")}</td>
                      <td className="py-2.5 px-3 tabular-nums font-bold text-[#FF5800]">
                        ₹{(sv?.oneMonthRevisedRent ?? c.agreedRent ?? c.targetRent).toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        <div>₹{(sv?.monthlySavings ?? 0).toLocaleString("en-IN")}/mo</div>
                        <div className="text-[10px] text-emerald-700 font-bold">
                          {sv?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36}m Left: ₹
                          {(sv?.remainingLeaseSavings ?? sv?.projectedRemainingLeaseSavings ?? 0).toLocaleString("en-IN")}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-extrabold">
                        ₹{(sv?.realizedSavingsToDate ?? 0).toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold">
                        ₹{((sv?.monthlySavings ?? 0) * 6).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== 12. REPORTS & EXPORTS CENTER ==================== */}
      {subView === "reports" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121214] text-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#FFAC80]">
                10-Sheet Excel &amp; Executive Management PDF Suite
              </div>
              <h2 className="text-base font-extrabold mt-0.5">
                Download, Preview, or Print Portfolio Reports
              </h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPdfPreviewUrl("/api/cases/summary-pdf")}
                className="rounded-xl bg-[#FF5800] text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Executive PDF
              </button>
              <a
                href="/api/cases/summary-pdf?download=1"
                className="rounded-xl bg-white/15 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </a>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {REPORT_PRESETS.map((preset) => (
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
                        vendors,
                        role: "ADMIN",
                        preset: preset.id as ReportPreset,
                      });
                      showToast(`Exported ${preset.title} (.xlsx)`);
                    }}
                    className="flex-1 rounded-lg bg-[#121214] hover:bg-[#FF5800] text-white py-1.5 px-3 text-[11px] font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" /> Excel (.xlsx)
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

      {/* ==================== 13. ADMIN PORTAL SETTINGS ==================== */}
      {subView === "settings" && (
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6 max-w-3xl space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FF5800]">
            <Settings className="w-4 h-4" />
            Commercial, Billing, GST &amp; Reminder Configuration
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold mb-1">Company Name</label>
              <input
                value={settingsForm.companyName || ""}
                onChange={(e) => setSettingsForm({ ...settingsForm, companyName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Company GSTIN</label>
              <input
                value={settingsForm.companyGstin || ""}
                onChange={(e) => setSettingsForm({ ...settingsForm, companyGstin: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Registered Office Address</label>
              <input
                value={settingsForm.companyAddress || ""}
                onChange={(e) => setSettingsForm({ ...settingsForm, companyAddress: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Default Legal Charges (₹)</label>
              <input
                type="number"
                value={settingsForm.defaultLegalCharges ?? 1800}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultLegalCharges: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Client Service Months (Saved Rent ×)</label>
              <input
                type="number"
                value={settingsForm.defaultServiceMonths ?? 6}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultServiceMonths: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Vendor Fee Months (Saved Rent ×)</label>
              <input
                type="number"
                value={settingsForm.defaultVendorFeeMonths ?? 3}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultVendorFeeMonths: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Default GST (%)</label>
              <input
                type="number"
                value={settingsForm.defaultGstPercent ?? 18}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultGstPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Default Lease Months</label>
              <input
                type="number"
                value={settingsForm.defaultLeaseDurationMonths ?? 36}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultLeaseDurationMonths: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Follow-Up Reminder (Days)</label>
              <input
                type="number"
                value={settingsForm.followUpReminderDays ?? 180}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    followUpReminderDays: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.optionalRenewalOneMonthFee)}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      optionalRenewalOneMonthFee: e.target.checked,
                    })
                  }
                  className="accent-[#FF5800]"
                />
                Enable 1-Mo Renewal Fee
              </label>
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={savingSettings}
              onClick={async () => {
                setSavingSettings(true);
                try {
                  const res = await fetch("/api/settings", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(settingsForm),
                  });
                  if (res.ok) {
                    await onRefresh();
                    showToast("Portal commercial & SLA settings saved.");
                  }
                } finally {
                  setSavingSettings(false);
                }
              }}
              className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-5 py-2.5 text-xs font-bold"
            >
              {savingSettings ? "Saving Settings..." : "Save Configuration"}
            </button>
          </div>
        </div>
      )}

      {/* ADMIN PDF PREVIEW MODAL */}
      <PdfPreviewModal
        url={pdfPreviewUrl}
        title="PDF Document Preview"
        onClose={() => setPdfPreviewUrl(null)}
      />

      {/* ==================== 6. TEAM & LOGINS ==================== */}
      {subView === "users" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E5E7EB] p-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F15A24]">
              <UserPlus className="w-4 h-4" />
              Create New Login
            </div>
            <h2 className="text-lg font-extrabold text-[#18181B] mt-1">
              Add Client, Vendor, Admin, or Accounts User
            </h2>

            <form onSubmit={handleCreateUser} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-[#52525B] mb-1">
                  Full Name / Company Name
                </label>
                <input
                  required
                  value={userForm.name}
                  onChange={(e) =>
                    setUserForm({ ...userForm, name: e.target.value })
                  }
                  placeholder="e.g., Rohan Deshmukh / Davaindia"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#18181B] focus:outline-none focus:border-[#F15A24]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#52525B] mb-1">
                    Login Email
                  </label>
                  <input
                    required
                    type="email"
                    value={userForm.email}
                    onChange={(e) =>
                      setUserForm({ ...userForm, email: e.target.value })
                    }
                    placeholder="user@rentalportal.in"
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#18181B] focus:outline-none focus:border-[#F15A24]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#52525B] mb-1">
                    Phone Number
                  </label>
                  <input
                    value={userForm.phone}
                    onChange={(e) =>
                      setUserForm({ ...userForm, phone: e.target.value })
                    }
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#18181B] focus:outline-none focus:border-[#F15A24]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#52525B] mb-1">
                    Role
                  </label>
                  <select
                    value={userForm.role}
                    onChange={(e) =>
                      setUserForm({
                        ...userForm,
                        role: e.target.value as UserRole,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-bold text-[#18181B]"
                  >
                    <option value="CLIENT">Client (Site / Lease Owner)</option>
                    <option value="VENDOR">Vendor (Negotiator)</option>
                    <option value="ADMIN">Admin</option>
                    <option value="ACCOUNTS">Accounts &amp; Finance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#52525B] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showUserPassword ? "text" : "password"}
                      value={userForm.password}
                      onChange={(e) =>
                        setUserForm({ ...userForm, password: e.target.value })
                      }
                      placeholder="Min 4 chars"
                      className="w-full pl-3 pr-9 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#18181B] focus:outline-none focus:border-[#F15A24]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPassword((v) => !v)}
                      aria-label={showUserPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-0.5 rounded"
                    >
                      {showUserPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {userError && (
                <div className="rounded-xl text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-3 py-2">
                  {userError}
                </div>
              )}

              <button
                disabled={creatingUser}
                type="submit"
                className="w-full rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white py-2.5 text-xs font-bold"
              >
                {creatingUser ? "Creating Login..." : "Create User Login"}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E5E7EB] p-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181B] flex items-center gap-2 mb-4">
              <Users className="w-4 h-4 text-[#F15A24]" />
              Registered Portal Logins ({users.length})
            </h2>
            <div className="divide-y divide-[#E5E7EB] text-xs">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#18181B]">
                        {u.name}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          u.role === "ADMIN"
                            ? "bg-[#18181B] text-white"
                            : u.role === "VENDOR"
                            ? "bg-[#F15A24] text-white"
                            : u.role === "CLIENT"
                            ? "bg-[#FFF4EE] border border-[#FED7C3] text-[#C2410C]"
                            : "bg-[#F3F4F6] text-[#18181B]"
                        }`}
                      >
                        {u.role}
                      </span>
                    </div>
                    <div className="font-mono text-[#52525B] mt-0.5">
                      {u.email} • {u.phone}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditUserModal(u)}
                      className="rounded-xl px-3 py-1.5 font-bold border border-[#E5E7EB] bg-white hover:border-[#F15A24] text-[#18181B] transition"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleToggleUserActive(u.id, !u.active)}
                      className={`rounded-xl px-3 py-1.5 font-bold border transition ${
                        u.active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-gray-200 bg-gray-100 text-gray-500"
                      }`}
                    >
                      {u.active ? "Active" : "Disabled"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== EDIT CLIENT / USER MODAL ==================== */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-2xl w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between bg-[#F9FAFB]">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                  Edit {editingUser.role} Account
                </span>
                <h3 className="text-base font-extrabold text-[#18181B]">
                  {editingUser.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleSaveUserEdit}
              className="p-6 space-y-4 text-xs max-h-[80vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Company / Full Name *
                  </label>
                  <input
                    required
                    value={editUserForm.name}
                    onChange={(e) =>
                      setEditUserForm({ ...editUserForm, name: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Authorized Signatory / Contact Person
                  </label>
                  <input
                    value={editUserForm.authorizedPerson}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        authorizedPerson: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Primary Email *
                  </label>
                  <input
                    required
                    type="email"
                    value={editUserForm.email}
                    onChange={(e) =>
                      setEditUserForm({ ...editUserForm, email: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Secondary Emails (comma separated)
                  </label>
                  <input
                    value={editUserForm.secondaryEmails}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        secondaryEmails: e.target.value,
                      })
                    }
                    placeholder="e.g. accounts@company.com"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Phone Number
                  </label>
                  <input
                    value={editUserForm.phone}
                    onChange={(e) =>
                      setEditUserForm({ ...editUserForm, phone: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    Reset Password (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type={showEditUserPassword ? "text" : "password"}
                      value={editUserForm.password}
                      onChange={(e) =>
                        setEditUserForm({
                          ...editUserForm,
                          password: e.target.value,
                        })
                      }
                      placeholder="Leave blank to keep unchanged"
                      className="w-full pl-3.5 pr-9 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditUserPassword((v) => !v)}
                      aria-label={showEditUserPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                    >
                      {showEditUserPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    GSTIN
                  </label>
                  <input
                    value={editUserForm.gstin}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        gstin: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] font-mono text-sm uppercase text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#52525B] mb-1">
                    PAN Number
                  </label>
                  <input
                    value={editUserForm.pan}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        pan: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] font-mono text-sm uppercase text-[#18181B]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#52525B] mb-1">
                    Registered Office Address
                  </label>
                  <textarea
                    rows={2}
                    value={editUserForm.registeredAddress}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        registeredAddress: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#52525B] mb-1">
                    Corresponding Address
                  </label>
                  <textarea
                    rows={2}
                    value={editUserForm.correspondingAddress}
                    onChange={(e) =>
                      setEditUserForm({
                        ...editUserForm,
                        correspondingAddress: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm text-[#18181B]"
                  />
                </div>
              </div>

              {editUserError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 font-semibold text-red-700">
                  {editUserError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#18181B] px-4 py-2 font-bold"
                >
                  Cancel
                </button>
                <button
                  disabled={savingUserEdit}
                  type="submit"
                  className="rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white px-5 py-2 font-bold"
                >
                  {savingUserEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD STORE MODAL ==================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-xl w-full rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden">
            <div className="bg-[#F15A24] text-white p-5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/85">
                  Store Master Entry
                </span>
                <h3 className="text-lg font-extrabold">
                  Add Store with Client Assignment
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSingle} className="p-5 space-y-3 text-sm max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-[#52525B] mb-1">
                  Client (Owner Company)
                </label>
                <select
                  value={newForm.clientUserId}
                  onChange={(e) =>
                    setNewForm({ ...newForm, clientUserId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-semibold text-[#18181B]"
                >
                  <option value="">Admin Direct (No Client Account)</option>
                  {clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.name} ({cl.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Store ID *
                  </label>
                  <input
                    required
                    value={newForm.propertyCode}
                    onChange={(e) =>
                      setNewForm({ ...newForm, propertyCode: e.target.value })
                    }
                    placeholder="STR-101"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Store Name *
                  </label>
                  <input
                    required
                    value={newForm.clientName}
                    onChange={(e) =>
                      setNewForm({ ...newForm, clientName: e.target.value })
                    }
                    placeholder="Andheri Flagship Retail"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Landlord Name *
                  </label>
                  <input
                    required
                    value={newForm.landlordName}
                    onChange={(e) =>
                      setNewForm({ ...newForm, landlordName: e.target.value })
                    }
                    placeholder="Ramesh Kulkarni"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Short Address *
                  </label>
                  <input
                    required
                    value={newForm.area}
                    onChange={(e) =>
                      setNewForm({ ...newForm, area: e.target.value })
                    }
                    placeholder="Andheri East, Mumbai"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-drox-graphite mb-1">
                  Full Complete Address *
                </label>
                <input
                  required
                  value={newForm.propertyAddress}
                  onChange={(e) =>
                    setNewForm({ ...newForm, propertyAddress: e.target.value })
                  }
                  placeholder="Shop 4, Ground Floor, Solaris Hub, Saki Vihar Rd..."
                  className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Store Contact No *
                  </label>
                  <input
                    required
                    value={newForm.storePhone}
                    onChange={(e) =>
                      setNewForm({ ...newForm, storePhone: e.target.value })
                    }
                    placeholder="+91 22 4012 8890"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Landlord Contact No *
                  </label>
                  <input
                    required
                    value={newForm.landlordPhone}
                    onChange={(e) =>
                      setNewForm({ ...newForm, landlordPhone: e.target.value })
                    }
                    placeholder="+91 98201 44510"
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Existing Rent (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    value={newForm.currentRent}
                    onChange={(e) =>
                      setNewForm({ ...newForm, currentRent: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Live Date (Store Start) *
                  </label>
                  <input
                    type="date"
                    required
                    value={newForm.liveDate}
                    onChange={(e) =>
                      setNewForm({ ...newForm, liveDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Assign Vendor (Optional)
                  </label>
                  <select
                    value={newForm.assignedVendorId}
                    onChange={(e) =>
                      setNewForm({
                        ...newForm,
                        assignedVendorId: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs font-semibold"
                  >
                    <option value="">Not Assigned (Assign Later)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Vendor Work Access
                  </label>
                  <select
                    value={newForm.vendorAccessStatus}
                    onChange={(e) =>
                      setNewForm({
                        ...newForm,
                        vendorAccessStatus: e.target.value as VendorAccessStatus,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-drox-snow border border-gray-200 text-xs font-semibold"
                  >
                    <option value="LOCKED">Locked (Admin activates later)</option>
                    <option value="ACTIVE">Active Immediately</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-drox-graphite hover:text-drox-ink"
                >
                  Cancel
                </button>
                <button
                  disabled={creatingSingle}
                  type="submit"
                  className="rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white px-5 py-2 text-xs font-bold"
                >
                  {creatingSingle ? "Saving..." : "Save Store to DB"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== STORE INSPECT & STAGE/APPROVAL MODAL ==================== */}
      {selectedCase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-[#18181B] max-w-2xl w-full max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl border border-[#E5E7EB]">
            <div className="bg-[#F15A24] text-white p-5 flex items-start justify-between">
              <div>
                <span className="font-mono text-xs text-white/85 font-bold">
                  {selectedCase.propertyCode} • Live: {selectedCase.liveDate || "—"}
                </span>
                <h3 className="text-xl font-extrabold mt-0.5">
                  {selectedCase.clientName}
                </h3>
                <p className="text-xs text-white/90 mt-0.5">
                  {selectedCase.area} — {selectedCase.propertyAddress}
                </p>
                <p className="text-[11px] font-mono text-white/85 mt-1">
                  Landlord: {selectedCase.landlordName || "—"} ({selectedCase.landlordPhone || "—"}) • Store: {selectedCase.storePhone || "—"}
                </p>
              </div>
              <button
                onClick={() => setSelectedCase(null)}
                className="p-1.5 hover:bg-white/15 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Client Organization Ownership Card (Visible ONLY to Admin/Accounts) */}
              <div className="rounded-2xl bg-[#18181B] text-white p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFD8C7]">
                    Submitted By Client (Owner Account)
                  </span>
                </div>
                {selectedCase.clientAccount ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <div className="font-bold text-sm">
                        {selectedCase.clientAccount.name}
                      </div>
                      <div className="text-white/80">
                        {selectedCase.clientAccount.authorizedPerson
                          ? `Signatory: ${selectedCase.clientAccount.authorizedPerson} • `
                          : ""}
                        {selectedCase.clientAccount.email} •{" "}
                        {selectedCase.clientAccount.phone}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-white/85 sm:text-right">
                      <div>CIN: {selectedCase.clientAccount.cin || "—"}</div>
                      <div>
                        GSTIN: {selectedCase.clientAccount.gstin || "—"} | PAN:{" "}
                        {selectedCase.clientAccount.pan || "—"}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-white/80">
                    Uploaded directly by Portal Admin (not tied to a self-service Client account).
                  </div>
                )}
              </div>

              {/* Government & Lease Compliance Details */}
              <div className="rounded-2xl bg-drox-snow border border-gray-200 p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-drox-graphite block">
                    Premises & Area
                  </span>
                  <span className="font-semibold text-drox-ink">
                    {selectedCase.premisesType || "Commercial"}
                    {selectedCase.carpetAreaSqFt
                      ? ` (${selectedCase.carpetAreaSqFt} sq.ft.)`
                      : ""}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-drox-graphite block">
                    City / State / PIN
                  </span>
                  <span className="font-semibold text-drox-ink">
                    {selectedCase.city || "—"}, {selectedCase.state || "—"}{" "}
                    {selectedCase.pincode ? `- ${selectedCase.pincode}` : ""}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-drox-graphite block">
                    Ward / Agreement Reg No
                  </span>
                  <span className="font-mono font-semibold text-drox-ink">
                    {selectedCase.wardZone || "—"} / {selectedCase.agreementRegNo || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-drox-graphite block">
                    Landlord PAN / GSTIN
                  </span>
                  <span className="font-mono font-semibold text-drox-ink">
                    {selectedCase.landlordPan || "—"} / {selectedCase.landlordGstin || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-drox-graphite block">
                    Target Rent / Deposit
                  </span>
                  <span className="font-semibold text-drox-ink">
                    ₹{selectedCase.targetRent.toLocaleString("en-IN")}
                    {selectedCase.securityDeposit
                      ? ` • Dep ₹${selectedCase.securityDeposit.toLocaleString("en-IN")}`
                      : ""}
                  </span>
                </div>
              </div>

              {/* Admin 5-Stage + Approved Amount/% + Dates + Landlord Feedback Editor */}
              <div className="rounded-2xl bg-drox-cloud p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-drox-graphite">
                    Stage, Revised Amount, Dates &amp; Landlord Feedback
                  </div>
                  <div className="text-[10.5px] font-mono text-gray-600">
                    Portal: {fmtDate(selectedCase.createdAt)} • Vendor:{" "}
                    {fmtDate(selectedCase.vendorAssignedAt)}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Stage
                    </label>
                    <select
                      value={editStage}
                      onChange={(e) =>
                        setEditStage(e.target.value as NegotiationStage)
                      }
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-gray-200 font-bold"
                    >
                      <option value="NOT_ASSIGNED">Not Assigned</option>
                      <option value="ASSIGNED">Assigned</option>
                      <option value="IN_DISCUSSION">In Discussion</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="APPROVED">Approved</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-indigo-800 mb-1">
                      Landlord Proposed Rent (₹)
                    </label>
                    <input
                      type="number"
                      value={editProposedRent}
                      onChange={(e) => setEditProposedRent(e.target.value)}
                      placeholder={
                        selectedCase.caseTrack === "LEASE_RENEWAL"
                          ? "e.g. 90000 (Savings Base)"
                          : "Optional ask"
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Negotiated / Revised Rent (₹)
                    </label>
                    <input
                      type="number"
                      value={editAgreedRent}
                      onChange={(e) => setEditAgreedRent(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Revised Rent Effective From
                    </label>
                    <input
                      type="text"
                      value={editRevisedRentFrom}
                      onChange={(e) => setEditRevisedRentFrom(e.target.value)}
                      placeholder="e.g., Jan 2027 or 2027-01-01"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Saved % &amp; Lease-Left ({selectedCase.savings?.remainingLeaseMonths ?? selectedCase.leaseTermMonths ?? 36}m) Impact
                    </label>
                    <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 font-extrabold text-emerald-700 tabular-nums">
                      {inspectPreviewPct}% (₹
                      {Math.max(
                        0,
                        inspectBaselineRent - (Number(editAgreedRent) || 0)
                      ).toLocaleString("en-IN")}
                      /mo • Lease-Left: ₹
                      {(
                        Math.max(
                          0,
                          inspectBaselineRent - (Number(editAgreedRent) || 0)
                        ) * (selectedCase.savings?.remainingLeaseMonths ?? selectedCase.leaseTermMonths ?? 36)
                      ).toLocaleString("en-IN")}
                      )
                    </div>
                  </div>
                </div>
                {(editStage === "REJECTED" || editFeedbackPending) && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-red-700">
                        Standardized Rejection Reason / Pending Feedback
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editFeedbackPending}
                          onChange={(e) => {
                            setEditFeedbackPending(e.target.checked);
                            if (e.target.checked && editStage === "REJECTED") {
                              setEditStage("IN_DISCUSSION");
                            }
                          }}
                          className="accent-amber-600"
                        />
                        Keep Under Discussion (Landlord Feedback Pending)
                      </label>
                    </div>
                    <select
                      value={
                        REJECTION_REASONS.includes(editDeclineReason as (typeof REJECTION_REASONS)[number])
                          ? editDeclineReason
                          : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) {
                          setEditDeclineReason(e.target.value);
                          if (e.target.value === "Landlord Feedback Pending") {
                            setEditFeedbackPending(true);
                            setEditStage("IN_DISCUSSION");
                          }
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-red-200 text-xs font-semibold"
                    >
                      <option value="">-- Choose Standardized Rejection Reason --</option>
                      {REJECTION_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <input
                      value={editDeclineReason}
                      onChange={(e) => setEditDeclineReason(e.target.value)}
                      placeholder="Custom detail / landlord remarks..."
                      className="w-full px-3 py-2 rounded-xl bg-white border border-red-200 text-xs"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-drox-graphite mb-1">
                      Next Follow-Up Date
                    </label>
                    <input
                      type="date"
                      value={editNextFollowUp}
                      onChange={(e) => setEditNextFollowUp(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = selectedCase;
                        setSelectedCase(null);
                        setDetailCase(cur);
                      }}
                      className="w-full rounded-xl bg-[#121214] hover:bg-[#FF5800] text-white py-2 px-3 text-xs font-bold transition"
                    >
                      Open Complete Site Detail, Docs &amp; Timeline →
                    </button>
                  </div>
                </div>
                {editStage === "APPROVED" &&
                  selectedCase.caseTrack === "LEASE_RENEWAL" && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditAgreedRent(String(selectedCase.currentRent));
                        setEditDescription(
                          "Lease Renewal agreed at existing rent (0% cut) — proceed with Lease Renewal Agreement."
                        );
                      }}
                      className="rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 px-3 py-1 text-[11px] font-bold"
                    >
                      Set Existing Rent (Rent Negotiated: Not Done — Renewal Only)
                    </button>
                  )}
                <div>
                  <label className="block text-xs font-bold text-drox-graphite mb-1">
                    Description / Negotiation Summary
                  </label>
                  <textarea
                    rows={2}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Enter negotiation outcome, approved terms, or rejection reason..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    disabled={savingInspect}
                    onClick={handleSaveInspectUpdates}
                    className="rounded-xl bg-[#F15A24] hover:bg-[#D94D1A] text-white px-4 py-2 text-xs font-bold"
                  >
                    {savingInspect ? "Saving..." : "Save Stage & Approval Details"}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-drox-cloud p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs space-y-1">
                  <div className="font-bold uppercase tracking-wider text-drox-graphite">
                    Store Reports & Invoices
                  </div>
                  <div className="text-gray-500">
                    Download the negotiation summary PDF or view Accounts
                    invoice PDF when generated.
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPdfPreviewUrl(`/api/contracts/${selectedCase.id}/pdf`)}
                    className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview Summary
                  </button>
                  <a
                    href={`/api/contracts/${selectedCase.id}/pdf?download=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl bg-[#18181B] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#FFD8C7]" />
                    Summary PDF
                  </a>
                  {selectedCase.stage === "APPROVED" && (
                    <button
                      type="button"
                      onClick={() => setAgreementModalCase(selectedCase)}
                      className="rounded-xl bg-[#059669] hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      {selectedCase.agreementStatus === "PENDING_ADMIN"
                        ? "Approve & Send Agreement"
                        : selectedCase.agreementStatus === "APPROVED_SENT"
                        ? "View Agreement & PDF"
                        : "Draft / Send Agreement"}
                    </button>
                  )}
                  {selectedCase.billId && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPdfPreviewUrl(`/api/bills/${selectedCase.billId}/pdf`)}
                        className="rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:bg-[#FF5800] hover:text-white text-[#C2410C] px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview Invoice
                      </button>
                      <a
                        href={`/api/bills/${selectedCase.billId}/pdf?download=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl bg-[#F15A24] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-2"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        Invoice PDF
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedCase)}
                    className="rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Site
                  </button>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-drox-graphite mb-2">
                  Audit Trail
                </h4>
                <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 text-xs bg-white">
                  {selectedCase.auditTrail.map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="font-bold text-drox-orange">
                          {a.action}
                        </span>{" "}
                        <span className="text-drox-graphite">— {a.detail}</span>
                      </div>
                      <span className="font-mono text-[11px] text-gray-400 shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(a.timestamp).toLocaleTimeString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {analytics.nearExpiryRenewalsPending.length > 0 && !renewalPopupDismissed && (
        <PortalModal>
          <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-xl max-h-[86vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-amber-300 overflow-hidden">
              <div className="px-5 py-4 bg-gradient-to-r from-[#121214] to-amber-900 text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-amber-300" />
                  <div>
                    <h3 className="text-sm font-extrabold">
                      Lease Renewal Approaching (≤ 4 Months Left)
                    </h3>
                    <p className="text-[11px] text-white/80">
                      Please confirm lease renewal initiation — email notification will be dispatched automatically.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRenewalPopupDismissed(true)}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 overflow-y-auto flex-1 min-h-0">
                {analytics.nearExpiryRenewalsPending.map((c) => (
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
                        {c.city} • Expiry: <strong className="text-red-700">{c.leaseEndDate || "Approaching"}</strong>{" "}
                        ({c.daysToExpiry} days left) • Current Rent: <strong>₹{c.currentRent.toLocaleString("en-IN")}/mo</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={confirmingRenewalId === c.id}
                      onClick={() => void handleConfirmLeaseRenewal(c)}
                      className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-3.5 py-2 text-xs font-bold shrink-0 transition disabled:opacity-60"
                    >
                      {confirmingRenewalId === c.id
                        ? "Confirming & Emailing..."
                        : "Confirm Renewal & Send Email"}
                    </button>
                  </div>
                ))}
              </div>
              <div className="px-5 py-3 bg-[#FAFAFB] border-t border-[#E5E7EB] flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setRenewalPopupDismissed(true)}
                  className="px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-bold text-[#424242] hover:text-[#121214]"
                >
                  Remind Me Later
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white text-[#121214] max-w-md w-full rounded-2xl shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="bg-[#121214] text-white px-5 py-4 flex items-center justify-between border-b-4 border-red-600">
              <div className="flex items-center gap-2.5">
                <Trash2 className="w-4 h-4 text-red-400" />
                <h3 className="text-sm font-extrabold">
                  Delete Site {deleteTarget.propertyCode}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-[#424242] leading-relaxed">
                This will permanently remove{" "}
                <strong className="text-[#121214]">
                  {deleteTarget.propertyCode} — {deleteTarget.clientName}
                </strong>{" "}
                along with its call logs, audit history, agreements, and linked
                settlement invoices.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={deletingSite}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5E7EB] font-bold text-[#424242] hover:text-[#121214]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingSite}
                  onClick={handleConfirmDeleteSite}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingSite ? "Deleting..." : "Confirm Delete Site"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {agreementModalCase && (
        <AgreementDraftModal
          siteCase={agreementModalCase}
          role="ADMIN"
          onClose={() => setAgreementModalCase(null)}
          onSaved={async (updated) => {
            if (selectedCase?.id === updated.id) {
              setSelectedCase(updated);
            }
            await onRefresh();
            showToast(
              updated.agreementStatus === "APPROVED_SENT"
                ? "Agreement approved & dispatched via email + portal."
                : "Agreement draft saved."
            );
          }}
        />
      )}
    </div>
  );
}
