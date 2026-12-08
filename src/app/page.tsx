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
} from "lucide-react";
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
  const [clientTab, setClientTab] = useState<ClientTab>("requests");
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
    setClientTab("requests");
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

  const monthlySaved =
    data?.cases.reduce((acc, c) => {
      if (c.stage !== "APPROVED" || !c.agreedRent) return acc;
      return acc + Math.max(0, c.currentRent - c.agreedRent);
    }, 0) ?? 0;

  const totalBilled =
    data?.bills.reduce((acc, b) => acc + b.totalBillAmount, 0) ?? 0;

  const navBtnClass = (active: boolean) =>
    `w-full rounded-xl flex items-center justify-between px-3.5 py-2.5 text-xs font-bold transition ${
      active
        ? "bg-[#FFF3EE] text-[#F15A24]"
        : "text-[#52525B] hover:bg-[#F3F4F6] hover:text-[#18181B]"
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E5E7EB] text-[#18181B]">
      <div className="h-20 px-5 flex items-center justify-between border-b border-[#F3F4F6]">
        <RentalPortalLogo variant="light" size="sm" />
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F3F4F6]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4">
        <div className="rounded-2xl bg-[#18181B] p-4 text-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD8C7]">
            {user.role === "VENDOR"
              ? "My Invoices"
              : user.role === "ACCOUNTS"
              ? "Total Invoiced"
              : "Monthly Rent Saved"}
          </div>
          <div className="text-2xl font-extrabold tracking-tight text-white tabular-nums mt-1">
            ₹
            {(user.role === "ADMIN" || user.role === "CLIENT"
              ? monthlySaved
              : totalBilled
            ).toLocaleString("en-IN")}
          </div>
          <div className="mt-2 flex items-center justify-between text-[10px] font-bold">
            <span className="text-white/80">{user.role} PORTAL</span>
            <span className="w-2 h-2 rounded-full bg-[#F15A24]" />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 space-y-1">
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
                setClientTab("requests");
                setMobileMenuOpen(false);
              }}
              className={navBtnClass(clientTab === "requests")}
            >
              <span className="inline-flex items-center gap-3">
                <Building2 className="w-4 h-4" />
                My Sites &amp; Progress
              </span>
              <span className="rounded-full font-mono text-[10px] px-2 py-0.5 bg-[#F3F4F6] text-[#18181B]">
                {data?.cases.length ?? 0}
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
                New Reduction Request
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

      <div className="p-4 space-y-2.5 border-t border-[#F3F4F6]">
        {user.role === "ADMIN" && (
          <button
            onClick={() => selectAdminSection("excel")}
            className="w-full text-left rounded-2xl bg-[#F15A24] hover:bg-[#DC4B17] p-4 text-white transition group"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-white/85">
                  Bulk Site Import
                </div>
                <div className="text-sm font-bold mt-0.5 inline-flex items-center gap-1.5">
                  Upload Excel Sheet
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                <FileSpreadsheet className="w-4 h-4 text-white" />
              </div>
            </div>
          </button>
        )}

        {user.role === "CLIENT" && (
          <button
            onClick={() => {
              setClientTab("submit");
              setMobileMenuOpen(false);
            }}
            className="w-full text-left rounded-2xl bg-[#F15A24] hover:bg-[#DC4B17] p-4 text-white transition group"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-white/85">
                  Need Lower Rent?
                </div>
                <div className="text-sm font-bold mt-0.5 inline-flex items-center gap-1.5">
                  Submit Rent Request
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                <Plus className="w-4 h-4 text-white" />
              </div>
            </div>
          </button>
        )}

        <button
          onClick={handleLogout}
          className="w-full py-2 px-3 rounded-xl text-[#52525B] hover:text-[#18181B] hover:bg-[#F3F4F6] text-xs font-bold inline-flex items-center gap-2.5 transition"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F6F8] text-[#18181B]">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-20">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/25"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        <header className="sticky top-0 z-30 h-20 px-4 sm:px-8 flex items-center justify-between gap-4 bg-white border-b border-[#E5E7EB]">
          <div className="flex items-center gap-3 flex-1 max-w-2xl">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#18181B] hover:bg-[#F3F4F6]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {user.role === "ADMIN" ? (
              <>
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => {
                      setGlobalSearch(e.target.value);
                      setAdminViewBills(false);
                      setAdminView("cases");
                    }}
                    placeholder="Search Site ID, Store Name, Client, Landlord, City..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white text-xs font-medium text-[#18181B] placeholder-gray-400 focus:outline-none transition"
                  />
                </div>

                <div className="hidden sm:flex items-center gap-2 rounded-xl bg-[#F3F4F6] px-3 py-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#F15A24]" />
                  <select
                    value={stageFilter}
                    onChange={(e) => {
                      setStageFilter(e.target.value);
                      setAdminViewBills(false);
                      setAdminView("cases");
                    }}
                    className="bg-transparent text-xs font-bold text-[#18181B] focus:outline-none"
                  >
                    <option value="ALL">Filter: All 5 Stages</option>
                    <option value="NOT_ASSIGNED">Not Assigned</option>
                    <option value="ASSIGNED">Assigned</option>
                    <option value="IN_DISCUSSION">In Discussion</option>
                    <option value="REJECTED">Rejected</option>
                    <option value="APPROVED">Approved</option>
                  </select>
                </div>
              </>
            ) : (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#F15A24]">
                  {user.role} PORTAL
                </div>
                <div className="text-base font-bold text-[#18181B]">
                  Welcome back, {user.name}!
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {user.role === "ADMIN" && (
              <button
                onClick={() => {
                  setAdminViewBills(false);
                  setAdminView("cases");
                  setAddModalSignal((n) => n + 1);
                }}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add Site</span>
              </button>
            )}

            {user.role === "CLIENT" && (
              <button
                onClick={() => setClientTab("submit")}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Reduction Request</span>
              </button>
            )}

            {user.role === "VENDOR" && vendorTab === "sites" && (
              <button
                onClick={() => setMobileFramePreview((v) => !v)}
                className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                  mobileFramePreview
                    ? "bg-[#F15A24] text-white border-[#F15A24]"
                    : "bg-white border-[#E5E7EB] text-[#18181B]"
                }`}
              >
                <MonitorSmartphone className="w-3.5 h-3.5" />
                {mobileFramePreview ? "Phone View ON" : "Phone View"}
              </button>
            )}

            <button
              onClick={loadData}
              title="Refresh"
              className="p-2.5 rounded-xl bg-[#F3F4F6] text-[#52525B] hover:text-[#18181B] transition"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>

            <button
              onClick={() => {
                if (user.role === "ADMIN") selectAdminSection("audit");
                else void loadData();
              }}
              title="Activity"
              className="hidden sm:inline-flex p-2.5 rounded-xl bg-[#F3F4F6] text-[#52525B] hover:text-[#18181B] transition"
            >
              <Bell className="w-4 h-4" />
            </button>

            <div
              className="w-9 h-9 rounded-full bg-[#18181B] text-white flex items-center justify-center text-xs font-bold"
              title={`${user.name} (${user.email})`}
            >
              {user.name.slice(0, 2).toUpperCase()}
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
              onClick={() => setClientTab("requests")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "requests" ? "text-[#F15A24]" : "text-[#52525B]"
              }`}
            >
              <Building2 className="w-4 h-4" />
              My Sites ({data?.cases.length ?? 0})
            </button>
            <button
              onClick={() => setClientTab("submit")}
              className={`flex flex-col items-center gap-1 text-[10px] font-bold ${
                clientTab === "submit" ? "text-[#F15A24]" : "text-[#52525B]"
              }`}
            >
              <Plus className="w-4 h-4" />
              New Request
            </button>
            <button
              onClick={handleLogout}
              className="flex flex-col items-center gap-1 text-[10px] font-bold text-[#52525B]"
            >
              <LogOut className="w-4 h-4" />
              Logout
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
