"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  FileCheck2,
  Lock,
  Mail,
  MailCheck,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { PublicUser } from "@/types/portal";
import { RentalPortalLogo } from "./DroxcareLogo";
import { AuthPageShell } from "./AuthPageShell";
import { CaptchaBox } from "./CaptchaBox";

interface LoginScreenProps {
  onAuthenticateWithShutter: (
    authTask: () => Promise<PublicUser>
  ) => Promise<void>;
}

const SERVICE_HIGHLIGHTS = [
  {
    icon: TrendingDown,
    title: "Rent Cost Benchmarking",
    desc: "Structured lease cost reduction targets & market-backed negotiations.",
  },
  {
    icon: ShieldCheck,
    title: "Blind Client–Vendor Privacy",
    desc: "Clients and field vendors remain strictly isolated inside every deal.",
  },
  {
    icon: FileCheck2,
    title: "Audit & Invoice Automation",
    desc: "Complete call history, approved rent savings %, and GST invoice PDFs.",
  },
  {
    icon: MailCheck,
    title: "Live Email Notifications",
    desc: "Automatic SMTP alerts on submissions, stage updates, and approvals.",
  },
];

export function LoginScreen({ onAuthenticateWithShutter }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/captcha", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      setCaptchaSvg(d.svgDataUrl || "");
      setCaptchaToken(d.captchaToken || "");
      setCaptchaAnswer("");
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    refreshCaptcha();
  }, [refreshCaptcha]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await onAuthenticateWithShutter(async () => {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
            captchaToken,
            captchaAnswer: captchaAnswer.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Invalid login credentials.");
        }
        return data.user as PublicUser;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to connect to server."
      );
      await refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell>
      <div className="w-full max-w-[980px] rounded-[24px] bg-white border border-[#E5E7EB] shadow-[0_20px_60px_rgba(15,23,42,0.08)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-fade-up">
        {/* Left Clean Matte Light Showcase Panel */}
        <div className="lg:col-span-5 bg-[#FAFAFB] border-b lg:border-b-0 lg:border-r border-[#E5E7EB] p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <RentalPortalLogo variant="light" size="md" />

            <div className="pt-2 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4EE] border border-[#FED7C3] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                <Building2 className="w-3 h-3" />
                Enterprise Lease Desk
              </span>
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#18181B] leading-tight">
                Commercial Rent Reduction Portal
              </h1>
              <p className="text-xs leading-relaxed text-[#52525B]">
                Manage multi-store lease renegotiations, vendor call tracking,
                and verified settlement billing from one secure workspace.
              </p>
            </div>
          </div>

          {/* Portal Services Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {SERVICE_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl bg-white border border-[#E5E7EB] p-3 flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FFF4EE] text-[#F15A24] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#18181B]">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#52525B] leading-snug mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Login Form Panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-[400px] w-full mx-auto space-y-6">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#F15A24]">
                Portal Access
              </span>
              <h2 className="text-2xl font-extrabold text-[#18181B] mt-0.5">
                Sign In to Your Account
              </h2>
              <p className="text-xs text-[#52525B] mt-1">
                Admin, Client, Vendor &amp; Accounts teams sign in below.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.in"
                    className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#18181B] placeholder-gray-400 focus:outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#18181B] placeholder-gray-400 focus:outline-none transition"
                  />
                </div>
              </div>

              <CaptchaBox
                svgDataUrl={captchaSvg}
                answer={captchaAnswer}
                onChange={setCaptchaAnswer}
                onRefresh={refreshCaptcha}
              />

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11px] font-semibold text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white py-3 text-xs font-bold tracking-wide transition disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <span>{loading ? "Signing In..." : "Sign In to Portal"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Separate Client Sign Up Link */}
            <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-[#52525B]">New Corporate Client?</span>
              <Link
                href="/signup"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F3F4F6] hover:bg-[#FFF4EE] border border-[#E5E7EB] hover:border-[#F15A24] px-3.5 py-2 font-bold text-[#18181B] hover:text-[#F15A24] transition"
              >
                <span>Register Client Company</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AuthPageShell>
  );
}
