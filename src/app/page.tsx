"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Building2,
  FileSpreadsheet,
  Smartphone,
  ReceiptIndianRupee,
  MonitorSmartphone,
  RefreshCw,
  Search,
  Plus,
  Menu,
  X,
  PhoneCall,
  Users,
  LogOut,
  Bell,
  ArrowRight,
  SlidersHorizontal,
  Activity,
  FileCheck2,
  AlertTriangle,
  Flame,
  MailCheck,
} from "lucide-react";
import { evaluateCaseSla } from "@/lib/sla";
import { RentalPortalLogo } from "@/components/DroxcareLogo";
import { LoginScreen } from "@/components/LoginScreen";
import { ShutterOverlay, ShutterPhase } from "@/components/ShutterOverlay";
import {
  AdminDashboard,
  AdminSubView,
} from "@/components/AdminDashboard";
import {
  FieldNegotiatorView,
  VendorPage,
} from "@/components/FieldNegotiatorView";
import { AccountsBillsView } from "@/components/AccountsBillsView";
import { ClientPortalView, ClientTab } from "@/components/ClientPortalView";
import { AutoBill, NegotiationCase, PublicUser } from "@/types/portal";

interface PortalPayload {
  user: PublicUser;
  cases: NegotiationCase[];
  bills: AutoBill[];
  vendors: PublicUser[];
  users: PublicUser[];
}

export default function HomePage() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [adminView, setAdminView] = useState<AdminSubView>("overview");
  const [clientTab, setClientTab] = useState<ClientTab>("overview");
  const [vendorTab, setVendorTab] = useState<"sites" | "bills">("sites");
  const [vendorPage, setVendorPage] = useState<VendorPage>("overview");
  const [globalSearch, setGlobalSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [addModalSignal, setAddModalSignal] = useState(0);
  const [data, setData] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileFramePreview, setMobileFramePreview] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminViewBills, setAdminViewBills] = useState(false);
  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>("idle");
  const [shutterText, setShutterText] = useState(
    "Securing Session & Opening Portal..."
  );
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [sendingSla, setSendingSla] = useState(false);
  const [slaFeedback, setSlaFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/cases", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (res.status === 401) {
        setUser(null);
        setData(null);
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        setLoadError(
          errBody?.error || `Failed to load workspace (${res.status}).`
        );
        return;
      }
      const payload = (await res.json()) as PortalPayload;
      setUser(payload.user);
      setData(payload);
    } catch (err) {
      setLoadError(
        err instanceof Error && err.name === "AbortError"
          ? "Server took too long to respond. Click Retry below."
          : "Unable to connect to the server."
      );
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLoginSuccess = async (loggedIn: PublicUser) => {
    setUser(loggedIn);
    setAdminView("overview");
    setAdminViewBills(false);
    setClientTab("overview");
    setVendorTab("sites");
    setVendorPage("overview");
    await loadData();
  };

  const handleAuthenticateWithShutter = async (
    authTask: () => Promise<PublicUser>
  ) => {
    setShutterText("Signing in to Rental Portal...");
    setShutterPhase("closing");
    await new Promise((r) => setTimeout(r, 180));
    setShutterPhase("loading");

    try {
      const loggedIn = await authTask();
      setShutterText("Verified! Opening your workspace...");
      await handleLoginSuccess(loggedIn);
      await new Promise((r) => setTimeout(r, 180));
      setShutterPhase("opening");
      await new Promise((r) => setTimeout(r, 260));
      setShutterPhase("idle");
    } catch (err) {
      setShutterPhase("opening");
      await new Promise((r) => setTimeout(r, 240));
      setShutterPhase("idle");
      throw err;
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setData(null);
    setMobileMenuOpen(false);
  };

  if (!authChecked) {
    return (
      <>
        <div className="min-h-screen bg-[#F5F6F8] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-[#F15A24] border-t-transparent rounded-full animate-spin" />
        </div>
        <ShutterOverlay phase={shutterPhase} statusText={shutterText} />
      </>
    );
  }

  if (!user) {
    return (
      <>
        <LoginScreen
          onAuthenticateWithShutter={handleAuthenticateWithShutter}
        />
        <ShutterOverlay phase={shutterPhase} statusText={shutterText} />
      </>
    );
  }

  const selectAdminSection = (section: AdminSubView) => {
    setAdminViewBills(false);
    setAdminView(section);
    setMobileMenuOpen(false);
  };

  const totalCalls =
    data?.cases.reduce((acc, c) => acc + (c.callLogs?.length || 0), 0) ?? 0;
  const totalAudits =
    data?.cases.reduce((acc, c) => acc + (c.auditTrail?.length || 0), 0) ?? 0;
  const pendingAgreements =
    data?.cases.filter((c) => c.agreementStatus === "PENDING_ADMIN").length ?? 0;

  const monthlySaved =
    data?.cases.reduce((acc, c) => {
      if (c.stage !== "APPROVED" || !c.agreedRent) return acc;
      return acc + Math.max(0, c.currentRent - c.agreedRent);
    }, 0) ?? 0;

  const totalBilled =
    data?.bills.reduce((acc, b) => acc + b.totalBillAmount, 0) ?? 0;

  const liveSlaItems = (data?.cases || []).map((c) => evaluateCaseSla(c));
  const urgentSlaAlerts = liveSlaItems.filter(
    (s) => s.heatTier === "CRITICAL" || s.heatTier === "HOT" || s.heatTier === "WARM"
  );
  const clientReadyAgreements =
    user.role === "CLIENT"
      ? (data?.cases || []).filter(
          (c) =>
            c.agreementStatus === "SENT_TO_CLIENT" ||
            c.agreementStatus === "APPROVED_SENT"
        )
      : [];
  const totalAlertCount =
    urgentSlaAlerts.length +
    (user.role === "ADMIN" ? pendingAgreements : clientReadyAgreements.length);

  const recentAuditFeed = (data?.cases || [])
    .flatMap((c) =>
      (c.auditTrail || []).map((a) => ({
        id: a.id,
        propertyCode: c.propertyCode,
        action: a.action,
        detail: a.detail,
        timestamp: a.timestamp,
      }))
    )
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )
    .slice(0, 6);

  const handleTriggerSlaEmails = async () => {
    setSendingSla(true);
    setSlaFeedback(null);
    try {
      const res = await fetch("/api/alerts/sla", { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        setSlaFeedback(body.error || "Could not send SLA alert emails.");
        return;
      }
      const r = body.report;
      setSlaFeedback(
        `Sent ${r.sent} SLA alert email(s) via SMTP${
          r.recipients?.length ? ` to ${r.recipients.join(", ")}` : ""
        }.`
      );
    } catch {
      setSlaFeedback("Network error while sending SLA alert emails.");
    } finally {
      setSendingSla(false);
    }
  };

  const navBtnClass = (active: boolean) =>
    `w-full flex items-center justify-between px-4 py-2.5 text-xs font-bold transition border-l-[3px] rounded-r-lg ${
      active
        ? "bg-[#FFF3EC] text-[#FF5800] border-[#FF5800]"
        : "text-[#424242] border-transparent hover:bg-[#F8F9FA] hover:text-[#121214]"
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E5E7EB] text-[#121214]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#F4F5F7]">
        <RentalPortalLogo variant="light" size="sm" />
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#424242] hover:text-[#121214] hover:bg-[#F4F5F7]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Action Button right under Logo (Reference Layout) */}
      <div className="p-4">
        {user.role === "ADMIN" && (
          <button
            onClick={() => {
              setAdminViewBills(false);
              setAdminView("cases");
              setAddModalSignal((n) => n + 1);
              setMobileMenuOpen(false);
            }}
            className="w-full rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white py-2.5 px-4 text-xs font-bold tracking-wide inline-flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            ADD NEW STORE
          </button>
        )}
        {user.role === "CLIENT" && (
          <button
            onClick={() => {
              setClientTab("submit");
              setMobileMenuOpen(false);
            }}
            className="w-full rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white py-2.5 px-4 text-xs font-bold tracking-wide inline-flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            NEW REDUCTION REQUEST
          </button>
        )}
        {user.role === "VENDOR" && (
          <button
            onClick={() => {
              setVendorTab("sites");
              setVendorPage("call-sheet");
              setMobileMenuOpen(false);
            }}
            className="w-full rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white py-2.5 px-4 text-xs font-bold tracking-wide inline-flex items-center justify-center gap-2 shadow-sm transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            UPLOAD CALL SHEET
          </button>
        )}
        {user.role === "ACCOUNTS" && (
          <div className="w-full rounded-lg bg-[#121214] text-white py-2.5 px-4 text-xs font-bold tracking-wide text-center">
            FINANCE &amp; INVOICES
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto pr-3 space-y-1">
        {user.role === "ADMIN" && (
          <>
            <button
              onClick={() => selectAdminSection("overview")}
              className={navBtnClass(!adminViewBills && adminView === "overview")}
            >
              <span className="inline-flex items-center gap-3">
                <LayoutDashboard className="w-4 h-4" />
                Overview
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("cases")}
              className={navBtnClass(!adminViewBills && adminView === "cases")}
            >
              <span className="inline-flex items-center gap-3">
                <Building2 className="w-4 h-4" />
                Sites &amp; Stages
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.cases.length ?? 0}
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("agreements")}
              className={navBtnClass(!adminViewBills && adminView === "agreements")}
            >
              <span className="inline-flex items-center gap-3">
                <FileCheck2 className="w-4 h-4" />
                Agreements
              </span>
              <span
                className={`rounded-full font-mono text-[10px] px-2 py-0.5 font-bold ${
                  pendingAgreements > 0
                    ? "bg-[#F15A24] text-white"
                    : "bg-[#F3F4F6] text-[#18181B]"
                }`}
              >
                {pendingAgreements > 0
                  ? `${pendingAgreements} Pending`
                  : data?.cases.filter((c) => c.stage === "APPROVED").length ?? 0}
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("excel")}
              className={navBtnClass(!adminViewBills && adminView === "excel")}
            >
              <span className="inline-flex items-center gap-3">
                <FileSpreadsheet className="w-4 h-4" />
                Excel Hub
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("calls")}
              className={navBtnClass(!adminViewBills && adminView === "calls")}
            >
              <span className="inline-flex items-center gap-3">
                <PhoneCall className="w-4 h-4" />
                Call Logs
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {totalCalls}
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("audit")}
              className={navBtnClass(!adminViewBills && adminView === "audit")}
            >
              <span className="inline-flex items-center gap-3">
                <Activity className="w-4 h-4" />
                Audit Logs
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {totalAudits}
              </span>
            </button>

            <button
              onClick={() => {
                setAdminViewBills(true);
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(adminViewBills)}
            >
              <span className="inline-flex items-center gap-3">
                <ReceiptIndianRupee className="w-4 h-4" />
                Invoices
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#FFF3EE] text-[#F15A24] font-bold">
                {data?.bills.length ?? 0}
              </span>
            </button>

            <button
              onClick={() => selectAdminSection("users")}
              className={navBtnClass(!adminViewBills && adminView === "users")}
            >
              <span className="inline-flex items-center gap-3">
                <Users className="w-4 h-4" />
                Team &amp; Logins
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.users.length ?? 0}
              </span>
            </button>
          </>
        )}

        {user.role === "CLIENT" && (
          <>
            <button
              onClick={() => {
                setClientTab("overview");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "overview")}
            >
              <span className="inline-flex items-center gap-3">
                <LayoutDashboard className="w-4 h-4" />
                Overview &amp; Charts
              </span>
            </button>

            <button
              onClick={() => {
                setClientTab("sites");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "sites")}
            >
              <span className="inline-flex items-center gap-3">
                <Building2 className="w-4 h-4" />
                My Sites
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.cases.length ?? 0}
              </span>
            </button>

            <button
              onClick={() => {
                setClientTab("timeline");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "timeline")}
            >
              <span className="inline-flex items-center gap-3">
                <Activity className="w-4 h-4" />
                Timeline &amp; Status
              </span>
            </button>

            <button
              onClick={() => {
                setClientTab("agreements");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "agreements")}
            >
              <span className="inline-flex items-center gap-3">
                <FileCheck2 className="w-4 h-4" />
                Agreements
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.cases.filter((c) => c.agreementStatus === "APPROVED_SENT").length ?? 0}
              </span>
            </button>

            <button
              onClick={() => {
                setClientTab("excel");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "excel")}
            >
              <span className="inline-flex items-center gap-3">
                <FileSpreadsheet className="w-4 h-4" />
                Upload Excel
              </span>
            </button>

            <button
              onClick={() => {
                setClientTab("submit");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "submit")}
            >
              <span className="inline-flex items-center gap-3">
                <Plus className="w-4 h-4" />
                New Request
              </span>
            </button>
          </>
        )}

        {user.role === "VENDOR" && (
          <>
            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("overview");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(
                vendorTab === "sites" && vendorPage === "overview"
              )}
            >
              <span className="inline-flex items-center gap-3">
                <LayoutDashboard className="w-4 h-4" />
                Overview &amp; KPIs
              </span>
            </button>

            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("stores");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(
                vendorTab === "sites" && vendorPage === "stores"
              )}
            >
              <span className="inline-flex items-center gap-3">
                <Building2 className="w-4 h-4" />
                Stores &amp; Add Status
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.cases.length ?? 0}
              </span>
            </button>

            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("call-sheet");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(
                vendorTab === "sites" && vendorPage === "call-sheet"
              )}
            >
              <span className="inline-flex items-center gap-3">
                <FileSpreadsheet className="w-4 h-4" />
                Upload Call Sheet
              </span>
            </button>

            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("history");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(
                vendorTab === "sites" && vendorPage === "history"
              )}
            >
              <span className="inline-flex items-center gap-3">
                <PhoneCall className="w-4 h-4" />
                Call &amp; Audit History
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {totalCalls}
              </span>
            </button>

            <button
              onClick={() => {
                setVendorTab("bills");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(vendorTab === "bills")}
            >
              <span className="inline-flex items-center gap-3">
                <ReceiptIndianRupee className="w-4 h-4" />
                My Invoices
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#FFF3EE] text-[#F15A24] font-bold">
                {data?.bills.length ?? 0}
              </span>
            </button>
          </>
        )}

        {user.role === "ACCOUNTS" && (
          <button className={navBtnClass(true)}>
            <span className="inline-flex items-center gap-3">
              <ReceiptIndianRupee className="w-4 h-4" />
              Rate Invoices
            </span>
            <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#FFF3EE] text-[#F15A24] font-bold">
              {data?.bills.length ?? 0}
            </span>
          </button>
        )}
      </div>

      <div className="p-4 space-y-2.5 border-t border-[#F4F5F7]">
        <div className="rounded-xl bg-[#121214] p-3.5 text-white">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
            {user.role === "VENDOR"
              ? "My Invoices"
              : user.role === "ACCOUNTS"
              ? "Total Invoiced"
              : "Monthly Savings"}
          </div>
          <div className="text-lg font-extrabold tracking-tight text-white tabular-nums mt-0.5">
            ₹
            {(user.role === "ADMIN" || user.role === "CLIENT"
              ? monthlySaved
              : totalBilled
            ).toLocaleString("en-IN")}
          </div>
          {user.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => selectAdminSection("excel")}
              className="mt-2 w-full rounded-lg bg-white/10 hover:bg-[#FF5800] text-white py-1.5 px-2.5 text-[11px] font-bold inline-flex items-center justify-between transition"
            >
              <span>Excel Import</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
          {user.role === "CLIENT" && (
            <button
              type="button"
              onClick={() => {
                setClientTab("excel");
                setMobileMenuOpen(false);
              }}
              className="mt-2 w-full rounded-lg bg-white/10 hover:bg-[#FF5800] text-white py-1.5 px-2.5 text-[11px] font-bold inline-flex items-center justify-between transition"
            >
              <span>Upload Excel</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          onClick={handleLogout}
          className="w-full py-2 px-3 rounded-lg text-[#424242] hover:text-[#121214] hover:bg-[#F4F5F7] text-xs font-bold inline-flex items-center gap-2.5 transition"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F5F7] text-[#121214]">
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen z-20">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-60 h-full shadow-xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/25"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-7 flex items-center justify-between gap-4 bg-white border-b border-[#E5E7EB]">
          <div className="flex items-center gap-3 flex-1 max-w-2xl">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#121214] hover:bg-[#F4F5F7]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {user.role === "ADMIN" ? (
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#424242]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    setAdminViewBills(false);
                    setAdminView("cases");
                  }}
                  placeholder="Search store code, client, landlord, city..."
                  className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] focus:border-[#FF5800] focus:bg-white text-xs font-medium text-[#121214] placeholder-[#424242]/60 focus:outline-none transition"
                />
              </div>
            ) : (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#FF5800]">
                  {user.role} PORTAL
                </div>
                <div className="text-sm font-bold text-[#121214]">
                  Welcome back, {user.name}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {user.role === "VENDOR" && vendorTab === "sites" && (
              <button
                onClick={() => setMobileFramePreview((v) => !v)}
                className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  mobileFramePreview
                    ? "bg-[#FF5800] text-white border-[#FF5800]"
                    : "bg-white border-[#E5E7EB] text-[#121214]"
                }`}
              >
                <MonitorSmartphone className="w-3.5 h-3.5" />
                {mobileFramePreview ? "Phone ON" : "Phone"}
              </button>
            )}

            <button
              onClick={loadData}
              title="Refresh Workspace"
              className="p-2 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-[#424242] hover:text-[#121214] transition"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen((v) => !v);
                  setSlaFeedback(null);
                }}
                title="Live Alerts & Email Notifications"
                className="inline-flex relative p-2 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] hover:border-[#FF5800] text-[#424242] hover:text-[#121214] transition"
              >
                <Bell className="w-4 h-4" />
                {totalAlertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#FF5800] text-white text-[9px] font-bold flex items-center justify-center">
                    {totalAlertCount}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl bg-white border border-[#E5E7EB] shadow-2xl z-50 overflow-hidden">
                  <div className="bg-[#121214] text-white px-4 py-3 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAC80]">
                        Live Alerts &amp; Email Center
                      </div>
                      <div className="text-xs font-extrabold">
                        {totalAlertCount} Active Priority Notice(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="p-1 rounded-lg hover:bg-white/15"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {user.role === "ADMIN" && (
                    <div className="p-3 bg-[#FFF3ED] border-b border-[#FFAC80]/60 space-y-2">
                      <button
                        type="button"
                        disabled={sendingSla}
                        onClick={handleTriggerSlaEmails}
                        className="w-full rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white py-2 px-3 text-xs font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
                      >
                        <MailCheck className="w-3.5 h-3.5" />
                        {sendingSla
                          ? "Sending SLA Alert Emails..."
                          : "Send Reported SLA Alert Emails (Vendors + Admin)"}
                      </button>
                      {slaFeedback && (
                        <div className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-semibold text-[#121214]">
                          {slaFeedback}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-[#F4F5F7]">
                    {user.role === "ADMIN" && pendingAgreements > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          selectAdminSection("agreements");
                          setAlertsOpen(false);
                        }}
                        className="w-full text-left p-3 hover:bg-[#F8F9FA] flex items-start gap-2.5"
                      >
                        <FileCheck2 className="w-4 h-4 text-[#FF5800] shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <div className="font-bold text-[#121214]">
                            {pendingAgreements} Agreement Draft(s) Need Approval
                          </div>
                          <div className="text-[11px] text-[#424242]">
                            Click to approve and dispatch PDF to client via email.
                          </div>
                        </div>
                      </button>
                    )}

                    {clientReadyAgreements.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setClientTab("agreements");
                          setAlertsOpen(false);
                        }}
                        className="w-full text-left p-3 hover:bg-[#F8F9FA] flex items-start gap-2.5"
                      >
                        <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <div className="font-bold text-[#121214]">
                            {c.propertyCode} — Legal Deed Ready
                          </div>
                          <div className="text-[11px] text-[#424242]">
                            Download blank-letterhead official PDF inside Agreements.
                          </div>
                        </div>
                      </button>
                    ))}

                    {urgentSlaAlerts.slice(0, 8).map((s) => (
                      <button
                        key={s.caseId}
                        type="button"
                        onClick={() => {
                          if (user.role === "ADMIN") selectAdminSection("overview");
                          else if (user.role === "VENDOR") {
                            setVendorTab("sites");
                            setVendorPage("stores");
                          } else if (user.role === "CLIENT") {
                            setClientTab("timeline");
                          }
                          setAlertsOpen(false);
                        }}
                        className="w-full text-left p-3 hover:bg-[#F8F9FA] flex items-start gap-2.5"
                      >
                        {s.heatTier === "CRITICAL" ? (
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        ) : (
                          <Flame className="w-4 h-4 text-[#FF5800] shrink-0 mt-0.5" />
                        )}
                        <div className="text-xs min-w-0">
                          <div className="font-bold text-[#121214] truncate">
                            {s.propertyCode} • {s.heatLabel}
                          </div>
                          <div className="text-[11px] text-[#424242] truncate">
                            {s.slaWindowLabel} • {s.remainingLabel}
                          </div>
                        </div>
                      </button>
                    ))}

                    {recentAuditFeed.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 bg-[#F8F9FA]/60 flex items-start gap-2.5 text-xs"
                      >
                        <MailCheck className="w-3.5 h-3.5 text-[#424242] shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono font-bold text-[#121214] text-[10.5px]">
                            {a.propertyCode} • {a.action.replace(/_/g, " ")}
                          </div>
                          <div className="text-[11px] text-[#424242] line-clamp-2">
                            {a.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Pill (Matching Reference Header) */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-[#E5E7EB]">
              <div className="w-8 h-8 rounded-full bg-[#FF5800] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden md:block leading-tight">
                <div className="text-xs font-bold text-[#121214]">
                  {user.name}
                </div>
                <div className="text-[10px] text-[#424242]">{user.email}</div>
              </div>
            </div>
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto px-4 sm:px-8 py-6 transition-all duration-300 ${
            user.role === "VENDOR" && vendorTab === "sites" && mobileFramePreview
              ? "max-w-[430px] border-x border-[#E5E7EB] bg-white my-4 rounded-2xl"
              : "max-w-[1400px]"
          }`}
        >
          {loadError ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-10 text-center space-y-4">
              <div className="text-sm font-bold text-red-600">{loadError}</div>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => void loadData()}
                  className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2 text-xs font-bold"
                >
                  Retry
                </button>
                <button
                  onClick={() => void handleLogout()}
                  className="rounded-xl bg-white border border-[#E5E7EB] px-4 py-2 text-xs font-bold text-[#18181B]"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : !data ? (
            <div className="rounded-2xl bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
              <div className="w-8 h-8 border-4 border-[#F15A24] border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="text-xs font-semibold text-[#52525B]">
                Loading workspace...
              </div>
            </div>
          ) : user.role === "ADMIN" ? (
            adminViewBills ? (
              <AccountsBillsView
                bills={data.bills}
                cases={data.cases}
                onRefresh={loadData}
              />
            ) : (
              <AdminDashboard
                user={user}
                subView={adminView}
                onChangeSubView={setAdminView}
                globalSearch={globalSearch}
                onChangeGlobalSearch={setGlobalSearch}
                stageFilter={stageFilter}
                onChangeStageFilter={setStageFilter}
                cases={data.cases}
                bills={data.bills}
                vendors={data.vendors}
                users={data.users}
                onRefresh={loadData}
                openAddModalSignal={addModalSignal}
              />
            )
          ) : user.role === "CLIENT" ? (
            <ClientPortalView
              user={user}
              tab={clientTab}
              onChangeTab={setClientTab}
              cases={data.cases}
              onRefresh={loadData}
            />
          ) : user.role === "VENDOR" ? (
            vendorTab === "sites" ? (
              <FieldNegotiatorView
                user={user}
                page={vendorPage}
                onChangePage={setVendorPage}
                cases={data.cases}
                onRefresh={loadData}
                onGoToBills={() => setVendorTab("bills")}
              />
            ) : (
              <AccountsBillsView
                bills={data.bills}
                cases={data.cases}
                onRefresh={loadData}
                readOnly
              />
            )
          ) : (
            <AccountsBillsView
              bills={data.bills}
              cases={data.cases}
              onRefresh={loadData}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E5E7EB] flex items-center justify-around h-16">
        {user.role === "ADMIN" ? (
          <>
            <button
              onClick={() => selectAdminSection("overview")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                !adminViewBills && adminView === "overview"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              Overview
            </button>
            <button
              onClick={() => selectAdminSection("cases")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                !adminViewBills && adminView === "cases"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <Building2 className="w-4 h-4" />
              Sites
            </button>
            <button
              onClick={() => selectAdminSection("audit")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                !adminViewBills && adminView === "audit"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <Activity className="w-4 h-4" />
              Audit
            </button>
            <button
              onClick={handleLogout}
              className="flex flex-col items-center gap-1 text-[10px] font-bold text-[#52525B]"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </>
        ) : user.role === "CLIENT" ? (
          <>
            <button
              onClick={() => setClientTab("overview")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "overview" ? "text-[#FF5800]" : "text-[#424242]"
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              Overview
            </button>
            <button
              onClick={() => setClientTab("sites")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "sites" ? "text-[#FF5800]" : "text-[#424242]"
              }`}
            >
              <Building2 className="w-4 h-4" />
              Sites ({data?.cases.length ?? 0})
            </button>
            <button
              onClick={() => setClientTab("timeline")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "timeline" ? "text-[#FF5800]" : "text-[#424242]"
              }`}
            >
              <Activity className="w-4 h-4" />
              Timeline
            </button>
            <button
              onClick={() => setClientTab("agreements")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "agreements" ? "text-[#FF5800]" : "text-[#424242]"
              }`}
            >
              <FileCheck2 className="w-4 h-4" />
              Deeds
            </button>
            <button
              onClick={() => setClientTab("submit")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "submit" || clientTab === "excel"
                  ? "text-[#FF5800]"
                  : "text-[#424242]"
              }`}
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("overview");
              }}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                vendorTab === "sites" && vendorPage === "overview"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              Overview
            </button>
            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("stores");
              }}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                vendorTab === "sites" && vendorPage === "stores"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <Smartphone className="w-4 h-4" />
              Stores ({data?.cases.length ?? 0})
            </button>
            <button
              onClick={() => {
                setVendorTab("sites");
                setVendorPage("call-sheet");
              }}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                vendorTab === "sites" && vendorPage === "call-sheet"
                  ? "text-[#F15A24]"
                  : "text-[#52525B]"
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Call Sheet
            </button>
            <button
              onClick={handleLogout}
              className="flex flex-col items-center gap-1 text-[10px] font-bold text-[#52525B]"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </>
        )}
      </nav>
      <ShutterOverlay phase={shutterPhase} statusText={shutterText} />
    </div>
  );
}
