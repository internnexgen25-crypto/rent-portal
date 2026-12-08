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
} from "lucide-react";
import { formatDuration } from "@/lib/phone";
import {
  BeforeAfterRentChart,
  HorizontalMetricChart,
  StageDonutChart,
} from "./PortalCharts";
import {
  NegotiationCase,
  AutoBill,
  PublicUser,
  VendorAccessStatus,
  UserRole,
  NegotiationStage,
} from "@/types/portal";
import { StatusBadge, VendorAccessBadge } from "./StatusBadge";

export type AdminSubView =
  | "overview"
  | "cases"
  | "excel"
  | "calls"
  | "audit"
  | "users";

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
  onRefresh: () => Promise<void>;
  openAddModalSignal?: number;
}

interface ParsedExcelPreview {
  propertyCode: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  landlordName: string;
  area: string;
  propertyAddress: string;
  storePhone: string;
  landlordPhone: string;
  currentRent: number;
  liveDate: string;
  city: string;
  state: string;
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
  onRefresh,
  openAddModalSignal,
}: AdminDashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [clientFilter, setClientFilter] = useState<string>("ALL");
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
  const [showAddModal, setShowAddModal] = useState(false);

  const clients = useMemo(
    () => users.filter((u) => u.role === "CLIENT"),
    [users]
  );

  // Admin Inspect Edit state
  const [editStage, setEditStage] = useState<NegotiationStage>("NOT_ASSIGNED");
  const [editAgreedRent, setEditAgreedRent] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingInspect, setSavingInspect] = useState(false);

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
  const [userError, setUserError] = useState<string | null>(null);

  React.useEffect(() => {
    if (openAddModalSignal && openAddModalSignal > 0) {
      setShowAddModal(true);
    }
  }, [openAddModalSignal]);

  const openInspect = (c: NegotiationCase) => {
    setSelectedCase(c);
    setEditStage(c.stage);
    setEditAgreedRent(String(c.agreedRent ?? c.targetRent));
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
    const activeForVendor = cases.filter(
      (c) => c.vendorAccessStatus === "ACTIVE"
    ).length;
    const totalCurrentRent = cases.reduce((acc, c) => acc + c.currentRent, 0);
    const afterNegotiatedRent = cases.reduce(
      (acc, c) =>
        acc + (c.stage === "APPROVED" && c.agreedRent ? c.agreedRent : c.currentRent),
      0
    );
    const targetPortfolioRent = cases.reduce((acc, c) => acc + c.targetRent, 0);
    const monthlySavings = approvedCases.reduce(
      (acc, c) =>
        acc + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
      0
    );
    const annualSavings = monthlySavings * 12;
    const avgApprovedPct =
      approved > 0
        ? Number(
            (
              approvedCases.reduce(
                (acc, c) => acc + (c.approvedPercent ?? 0),
                0
              ) / approved
            ).toFixed(1)
          )
        : 0;
    const totalBilled = bills.reduce((acc, b) => acc + b.totalBillAmount, 0);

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

    return {
      total,
      notAssigned,
      assigned,
      inDiscussion,
      rejected,
      approved,
      activeForVendor,
      totalCurrentRent,
      afterNegotiatedRent,
      targetPortfolioRent,
      monthlySavings,
      annualSavings,
      avgApprovedPct,
      totalBilled,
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
      const matchesClient =
        clientFilter === "ALL" ||
        (clientFilter === "ADMIN_DIRECT"
          ? !c.clientUserId && !c.clientAccount
          : c.clientUserId === clientFilter || c.clientAccount?.id === clientFilter);
      return matchesQ && matchesStage && matchesClient;
    });
  }, [cases, globalSearch, stageFilter, clientFilter]);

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
    const XLSX = await import("xlsx");
    const exportRows = cases.map((c) => {
      const rec = (c.callLogs || []).filter(
        (l) => l.outcome === "ATTENDED"
      ).length;
      const notRec = (c.callLogs || []).filter(
        (l) => l.outcome === "NOT_ATTENDED"
      ).length;
      return {
        "Store ID": c.propertyCode,
        "Store Name": c.clientName,
        "Client Company": c.clientAccount?.name || "Admin Uploaded",
        "Client Email": c.clientAccount?.email || "",
        "Landlord Name": c.landlordName,
        "Short Address": c.area,
        "Full Complete Address": c.propertyAddress,
        "Store Contact No": c.storePhone,
        "Landlord Contact No": c.landlordPhone,
        "Existing Rent": c.currentRent,
        "Live Date": c.liveDate,
        Stage: c.stage,
        "Assigned Vendor": c.assignedNegotiator,
        "Vendor Access": c.vendorAccessStatus,
        "Approved Amount": c.agreedRent ?? "",
        "Approved %": c.approvedPercent ?? "",
        Description: c.description ?? c.notes ?? "",
        "Calls Received": rec,
        "Calls Not Received": notRec,
      };
    });
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "StoresReport");
    XLSX.writeFile(wb, "rental-portal-sites-report.xlsx");
    showToast("Exported live stores report to Excel.");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);

    const buffer = await file.arrayBuffer();
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

    const parsed: ParsedExcelPreview[] = rawRows.map((r, idx) => {
      const existing =
        Number(
          pickField(r, [
            "runningrental",
            "existingrent",
            "currentrent",
            "rent",
            "monthlyrent",
          ]).replace(/[^\d.]/g, "")
        ) || 50000;

      const district = pickField(r, ["district", "city", "region"]);
      const stateVal = pickField(r, ["state"]);
      const combinedArea =
        district && stateVal ? `${district}, ${stateVal}` : district || stateVal;
      const shortAddr =
        pickField(r, ["shortaddress", "area", "locality", "shortaddr"]) ||
        combinedArea ||
        "Short Address";
      const fullAddr =
        pickField(r, [
          "fullcompleteaddress",
          "fulladdress",
          "completeaddress",
          "propertyaddress",
          "address",
        ]) || (district && stateVal ? `District ${district}, ${stateVal}` : shortAddr);

      const rawLive = pickRaw(r, [
        "openingdate",
        "livedate",
        "livedatestorestart",
        "storestart",
        "storestartdate",
        "startdate",
      ]);

      const storeCode =
        pickField(r, ["storecode", "storeid", "propertycode", "code", "id"]) ||
        `STR-${100 + idx + 1}`;
      const carpetArea =
        Number(
          pickField(r, ["areasqft", "carpetareasqft", "sqft", "carpetarea"]).replace(
            /[^\d]/g,
            ""
          )
        ) || undefined;
      const startDt = parseExcelDate(pickRaw(r, ["startdate"]));
      const endDt = parseExcelDate(pickRaw(r, ["enddate"]));
      const asm = pickField(r, ["asm"]);
      const opsExec = pickField(r, ["opsexecasm", "opsexec"]);
      const metaNotes = [
        startDt && endDt ? `Lease: ${startDt} to ${endDt}` : "",
        asm ? `ASM: ${asm}` : "",
        opsExec ? `Ops Exec/ASM: ${opsExec}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      return {
        propertyCode: storeCode,
        clientName:
          pickField(r, ["storename", "clientname", "name", "store"]) ||
          (district ? `${district} (${storeCode})` : `Store #${idx + 1}`),
        clientCompany:
          pickField(r, ["client", "clientcompany", "company", "organization"]) ||
          "",
        clientEmail: pickField(r, ["clientemail", "companyemail"]) || "",
        landlordName:
          pickField(r, ["landlordname", "landlord", "ownername", "owner"]) ||
          "",
        area: shortAddr,
        propertyAddress: fullAddr,
        storePhone:
          pickField(r, [
            "contactnoofstore",
            "storecontactno",
            "storecontact",
            "storephone",
          ]) || "",
        landlordPhone:
          pickField(r, [
            "contactnumberofthelandlord",
            "landlordcontactno",
            "landlordcontact",
            "landlordphone",
            "ownerphone",
            "contact",
            "phone",
          ]) || "",
        currentRent: existing,
        liveDate: parseExcelDate(rawLive),
        city: district || "",
        state: stateVal || "",
        carpetAreaSqFt: carpetArea,
        notes: metaNotes || undefined,
        targetRent:
          Number(
            pickField(r, ["targetrent", "expectedrent"]).replace(/[^\d.]/g, "")
          ) || Math.round(existing * 0.85),
        assignedNegotiator:
          pickField(r, ["assignedvendor", "vendor", "assignednegotiator"]) || "",
      };
    });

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
      const res = await fetch(`/api/cases/${selectedCase.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: editStage,
          agreedRent: agreedNum > 0 ? agreedNum : undefined,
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

  const inspectPreviewPct =
    selectedCase && Number(editAgreedRent) > 0 && selectedCase.currentRent > 0
      ? Number(
          (
            ((selectedCase.currentRent - Number(editAgreedRent)) /
              selectedCase.currentRent) *
            100
          ).toFixed(2)
        )
      : 0;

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

      {/* ==================== 1. OVERVIEW DASHBOARD ==================== */}
      {subView === "overview" && (
        <div className="space-y-6">
          {/* SIMPLE MATTE ORANGE & GREY KPI CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#F15A24] border border-[#D94D1A] p-5 text-white flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/90">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Total Savings
                </span>
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
                  Avg {analytics.avgApprovedPct}%
                </span>
              </div>
              <div className="mt-4">
                <div className="text-2xl font-extrabold tabular-nums">
                  ₹{analytics.monthlySavings.toLocaleString("en-IN")}
                  <span className="text-xs font-semibold text-white/85 ml-1">
                    /mo
                  </span>
                </div>
                <div className="text-xs text-white/90 mt-1 font-medium">
                  ₹{analytics.annualSavings.toLocaleString("en-IN")}/yr saved ({analytics.approved}/{analytics.total} sites done)
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#52525B]">
                  Before Negotiated Rent
                </span>
                <span className="rounded-full bg-[#F3F4F6] text-[#18181B] px-2.5 py-0.5 text-[11px] font-bold">
                  {analytics.total} Sites
                </span>
              </div>
              <div className="mt-4">
                <div className="text-2xl font-extrabold text-[#18181B] tabular-nums">
                  ₹{analytics.totalCurrentRent.toLocaleString("en-IN")}
                  <span className="text-xs font-medium text-[#52525B] ml-1">
                    /mo
                  </span>
                </div>
                <div className="text-xs text-[#52525B] mt-1 font-medium">
                  Original monthly rent before reduction
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#52525B]">
                  After Negotiated Rent
                </span>
                <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-[11px] font-bold">
                  {analytics.approved} Approved
                </span>
              </div>
              <div className="mt-4">
                <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
                  ₹{analytics.afterNegotiatedRent.toLocaleString("en-IN")}
                  <span className="text-xs font-medium text-[#52525B] ml-1">
                    /mo
                  </span>
                </div>
                <div className="text-xs text-[#52525B] mt-1 font-medium">
                  Target goal: ₹{analytics.targetPortfolioRent.toLocaleString("en-IN")}/mo
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#52525B]">
                  Calls &amp; Billing
                </span>
                <IndianRupee className="w-4 h-4 text-[#F15A24]" />
              </div>
              <div className="mt-4">
                <div className="text-2xl font-extrabold text-[#18181B] tabular-nums">
                  ₹{analytics.totalBilled.toLocaleString("en-IN")}
                </div>
                <div className="text-xs text-[#52525B] mt-1 font-medium">
                  {bills.length} Invoices • {analytics.allCalls.length} Calls ({analytics.receivedCalls} Attended)
                </div>
              </div>
            </div>
          </div>

          {/* EXECUTIVE PORTFOLIO SUMMARY CHARTS */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5">
              <StageDonutChart
                title="Sites Progress & Stage Mix"
                subtitle="Click any stage to filter stores directly"
                centerValue={`${analytics.approved}/${analytics.total}`}
                centerLabel="Sites Done"
                segments={[
                  {
                    label: "Approved (Done)",
                    value: analytics.approved,
                    color: "#059669",
                    onClick: () => {
                      onChangeStageFilter("APPROVED");
                      onChangeSubView("cases");
                    },
                  },
                  {
                    label: "In Discussion",
                    value: analytics.inDiscussion,
                    color: "#F15A24",
                    onClick: () => {
                      onChangeStageFilter("IN_DISCUSSION");
                      onChangeSubView("cases");
                    },
                  },
                  {
                    label: "Assigned",
                    value: analytics.assigned,
                    color: "#FB923C",
                    onClick: () => {
                      onChangeStageFilter("ASSIGNED");
                      onChangeSubView("cases");
                    },
                  },
                  {
                    label: "Not Assigned",
                    value: analytics.notAssigned,
                    color: "#9CA3AF",
                    onClick: () => {
                      onChangeStageFilter("NOT_ASSIGNED");
                      onChangeSubView("cases");
                    },
                  },
                  {
                    label: "Rejected",
                    value: analytics.rejected,
                    color: "#DC2626",
                    onClick: () => {
                      onChangeStageFilter("REJECTED");
                      onChangeSubView("cases");
                    },
                  },
                ]}
              />
            </div>

            <div className="xl:col-span-7">
              <BeforeAfterRentChart
                title="Before Negotiated Rent vs After / Target Rent"
                subtitle="Site-level monthly rent savings comparison"
                items={analytics.rentComparisonItems}
              />
            </div>
          </div>

          {/* CALL OPERATIONS & PIPELINE */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5">
              <HorizontalMetricChart
                title="Vendor Call & Access Summary"
                subtitle={`Total Talk Time: ${formatDuration(analytics.totalTalkSec)} across ${analytics.allCalls.length} calls`}
                items={[
                  {
                    label: "Sites Unlocked (Active)",
                    value: analytics.activeForVendor,
                    formattedValue: `${analytics.activeForVendor} / ${analytics.total} sites`,
                    color: "#F15A24",
                  },
                  {
                    label: "Attended Calls",
                    value: analytics.receivedCalls,
                    formattedValue: `${analytics.receivedCalls} calls`,
                    color: "#059669",
                  },
                  {
                    label: "Not Attended / Missed",
                    value: analytics.notReceivedCalls,
                    formattedValue: `${analytics.notReceivedCalls} calls`,
                    color: "#DC2626",
                  },
                  {
                    label: "Incoming / Outgoing",
                    value: analytics.incomingCalls + analytics.outgoingCalls,
                    formattedValue: `${analytics.incomingCalls} In / ${analytics.outgoingCalls} Out`,
                    color: "#52525B",
                  },
                ]}
              />
            </div>

            <div className="xl:col-span-7 rounded-2xl bg-white border border-[#E5E7EB] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-base font-extrabold text-[#18181B]">
                    Site Pipeline Overview
                  </h2>
                  <p className="text-xs text-[#52525B] mt-0.5">
                    Click any stage below to filter sites in master view
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#18181B] px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                    Upload Sheet
                  </button>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="rounded-lg bg-[#F15A24] hover:bg-[#D94D1A] text-white px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Site
                  </button>
                </div>
              </div>

              <div className="space-y-3.5">
                {analytics.capsuleBars.map((bar) => (
                  <button
                    key={bar.label}
                    onClick={() => {
                      onChangeStageFilter(bar.filter);
                      onChangeSubView("cases");
                    }}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-[#18181B] group-hover:text-[#F15A24] transition-colors">
                        {bar.label}
                      </span>
                      <span className="font-mono text-[#52525B]">
                        {bar.count} sites ({bar.percent}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        style={{
                          width: `${bar.count > 0 ? Math.max(4, bar.percent) : 0}%`,
                        }}
                        className={`h-full rounded-full transition-all duration-500 ${
                          bar.highlight
                            ? "bg-[#F15A24]"
                            : bar.filter === "IN_DISCUSSION"
                            ? "bg-[#FB923C]"
                            : "bg-[#52525B]"
                        }`}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="xl:col-span-5 rounded-2xl bg-white border border-[#E5E7EB] p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-[#18181B]">
                      Client Accounts ({clients.length})
                    </h2>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      Click a client to view its submitted sites
                    </p>
                  </div>
                  <button
                    onClick={() => onChangeSubView("users")}
                    className="text-xs font-bold text-[#F15A24] hover:underline"
                  >
                    Manage →
                  </button>
                </div>

                <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
                  {analytics.clientSummaries.map((cs) => (
                    <button
                      key={cs.client.id}
                      onClick={() => {
                        setClientFilter(cs.client.id);
                        onChangeSubView("cases");
                      }}
                      className="w-full text-left rounded-xl bg-[#F3F4F6]/70 hover:bg-[#FFF4EE] border border-[#E5E7EB] hover:border-[#F15A24]/50 p-3 flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#18181B] truncate">
                            {cs.client.name}
                          </span>
                          <span className="rounded-full bg-white border border-[#E5E7EB] px-2 py-0.5 text-[10px] font-bold text-[#F15A24] shrink-0">
                            {cs.siteCount} {cs.siteCount === 1 ? "site" : "sites"}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#52525B] truncate mt-0.5">
                          {cs.client.email}
                          {cs.client.city ? ` • ${cs.client.city}` : ""}
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-xs font-bold text-[#18181B]">
                          ₹{cs.totalRent.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[10px] text-[#52525B]">
                          {cs.approvedCount} approved
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* VENDOR PERFORMANCE & LIVE SITE PROGRESS */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 rounded-2xl bg-white border border-[#E5E7EB] p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-extrabold text-[#18181B]">
                    Vendor Team Performance
                  </h2>
                  <p className="text-xs text-[#52525B]">
                    Assigned stores, active work access, calls & approvals
                  </p>
                </div>
                <button
                  onClick={() => onChangeSubView("users")}
                  className="rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#18181B] px-3 py-1.5 text-xs font-semibold"
                >
                  + Team
                </button>
              </div>

              <div className="space-y-2.5">
                {analytics.vendorSummaries.map((vs) => (
                  <div
                    key={vs.vendor.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#F15A24] text-white flex items-center justify-center text-xs font-bold shrink-0">
                        {vs.vendor.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#18181B] truncate">
                          {vs.vendor.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#52525B]">
                          {vs.assignedCount} assigned • {vs.activeCount} active
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs">
                      <div className="text-center">
                        <div className="font-bold text-[#18181B] tabular-nums">
                          {vs.callsCount}
                        </div>
                        <div className="text-[10px] text-[#52525B]">Calls</div>
                      </div>
                      <div className="text-center">
                        <div className="font-bold text-emerald-700 tabular-nums">
                          {vs.approvedCount}
                        </div>
                        <div className="text-[10px] text-[#52525B]">Approved</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeGlobalSearch(vs.vendor.name);
                          onChangeSubView("cases");
                        }}
                        className="rounded-lg bg-[#18181B] hover:bg-[#F15A24] text-white px-2.5 py-1.5 text-[11px] font-semibold transition"
                      >
                        Sites
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="xl:col-span-6 rounded-2xl bg-white border border-[#E5E7EB] p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-extrabold text-[#18181B]">
                    Latest Sites & Client Allocation
                  </h2>
                  <p className="text-xs text-[#52525B]">
                    Click any store to inspect details, client & approvals
                  </p>
                </div>
                <button
                  onClick={() => onChangeSubView("cases")}
                  className="text-xs font-bold text-[#F15A24] hover:underline"
                >
                  View All →
                </button>
              </div>

              {cases.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F3F4F6]/60 p-6 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-[#18181B]">
                      No sites loaded yet
                    </div>
                    <p className="text-xs text-[#52525B] mt-1">
                      Upload an Excel sheet or add a site manually to begin.
                    </p>
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg bg-[#F15A24] hover:bg-[#D94D1A] text-white px-3.5 py-2 text-xs font-bold shrink-0"
                  >
                    Upload Excel
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cases.slice(0, 4).map((c) => {
                    const progress =
                      c.stage === "APPROVED" || c.stage === "REJECTED"
                        ? 100
                        : c.stage === "IN_DISCUSSION"
                        ? 60
                        : c.stage === "ASSIGNED"
                        ? 30
                        : 10;
                    return (
                      <div
                        key={c.id}
                        onClick={() => openInspect(c)}
                        className="cursor-pointer rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#F15A24] p-3.5 transition space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-[#F15A24]">
                              {c.propertyCode}
                            </span>
                            <span className="text-xs font-bold text-[#18181B] truncate">
                              {c.clientName}
                            </span>
                            <span className="rounded bg-[#FFF4EE] border border-[#FED7C3] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                              {c.clientAccount?.name || "Admin Direct"}
                            </span>
                          </div>
                          <StatusBadge stage={c.stage} />
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-bold tabular-nums text-[#18181B]">
                            {c.approvedPercent !== undefined
                              ? `${c.approvedPercent}% saved`
                              : `₹${c.currentRent.toLocaleString("en-IN")}`}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-[#E5E7EB] overflow-hidden">
                            <div
                              style={{ width: `${progress}%` }}
                              className="h-full rounded-full bg-[#F15A24]"
                            />
                          </div>
                          <span className="text-[11px] font-mono text-[#52525B] shrink-0">
                            {c.assignedNegotiator}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RECENT ACTIVITY FEED */}
          <div className="rounded-2xl bg-white border border-[#E5E7EB] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#18181B]">
                  Recent Vendor Status & Store Updates
                </h2>
                <p className="text-xs text-[#52525B]">
                  Latest tracked updates across all stores
                </p>
              </div>
              <button
                onClick={() => onChangeSubView("audit")}
                className="text-xs font-bold text-[#F15A24] hover:underline"
              >
                Full Audit Log →
              </button>
            </div>
            {analytics.allAuditLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F3F4F6]/60 p-6 text-center text-xs text-[#52525B]">
                No store updates yet. Upload your Excel sheet and activate vendors to track activity here.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {analytics.allAuditLogs.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-[#18181B] text-white px-2 py-0.5 font-mono text-[10px] font-bold">
                        {a.propertyCode}
                      </span>
                      <span className="font-mono text-[10px] text-[#52525B]">
                        {new Date(a.timestamp).toLocaleTimeString("en-IN")}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[#18181B]">
                      {a.action.replace(/_/g, " ")} •{" "}
                      <span className="text-[#F15A24]">{a.actor}</span>
                    </div>
                    <div className="text-xs text-[#52525B] line-clamp-2">
                      {a.detail}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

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
                  {filteredCases.map((c) => (
                    <tr
                      key={c.id}
                      className="hover:bg-[#F9FAFB] transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs font-bold text-[#F15A24]">
                          {c.propertyCode}
                        </span>
                        <div className="font-bold text-[#18181B] mt-0.5">
                          {c.clientName}
                        </div>
                        <div className="text-xs text-[#52525B]">
                          Landlord: {c.landlordName || "—"}
                        </div>
                        <div className="text-[11px] font-mono text-gray-500">
                          Store: {c.storePhone || "—"} | LL: {c.landlordPhone || "—"}
                        </div>
                        <div className="text-[10px] font-mono text-gray-400">
                          Live: {c.liveDate || "—"}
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
                        {c.agreedRent ? (
                          <div className="font-extrabold text-emerald-700 mt-0.5">
                            Approved: ₹{c.agreedRent.toLocaleString("en-IN")}
                            {c.approvedPercent !== undefined && (
                              <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px]">
                                {c.approvedPercent}%
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-gray-400">Not finalized</div>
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

                      <td className="py-3.5 px-4 max-w-[200px] space-y-1">
                        <StatusBadge stage={c.stage} />
                        {(c.description || c.declineReason || c.notes) && (
                          <div className="text-[11px] text-[#52525B] line-clamp-2">
                            {c.description || c.declineReason || c.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => openInspect(c)}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold bg-[#18181B] hover:bg-[#F15A24] text-white transition"
                        >
                          Inspect / Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
                  <input
                    required
                    type="password"
                    value={userForm.password}
                    onChange={(e) =>
                      setUserForm({ ...userForm, password: e.target.value })
                    }
                    placeholder="Min 4 chars"
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#18181B] focus:outline-none focus:border-[#F15A24]"
                  />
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
              ))}
            </div>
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

              {/* Admin 5-Stage + Approved Amount/% + Description Editor */}
              <div className="rounded-2xl bg-drox-cloud p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-drox-graphite">
                  Stage, Approved Amount & Description
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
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
                    <label className="block font-bold text-drox-graphite mb-1">
                      Approved / Proposed Rent (₹)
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
                      % Approved (Reduction)
                    </label>
                    <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 font-extrabold text-emerald-700 tabular-nums">
                      {inspectPreviewPct}% (₹
                      {Math.max(
                        0,
                        selectedCase.currentRent - (Number(editAgreedRent) || 0)
                      ).toLocaleString("en-IN")}
                      /mo saved)
                    </div>
                  </div>
                </div>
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
                  <a
                    href={`/api/contracts/${selectedCase.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl bg-drox-ink text-white px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-drox-peach" />
                    Download Summary PDF
                  </a>
                  {selectedCase.billId && (
                    <a
                      href={`/api/bills/${selectedCase.billId}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-drox-orange text-white px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      Download Invoice PDF
                    </a>
                  )}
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
    </div>
  );
}
