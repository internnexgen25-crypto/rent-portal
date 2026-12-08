"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { PublicUser } from "@/types/portal";
import { RentalPortalLogo } from "./DroxcareLogo";
import { AuthPageShell } from "./AuthPageShell";
import { CaptchaBox } from "./CaptchaBox";

interface LoginScreenProps {
  onAuthenticateWithShutter: (
    authTask: () => Promise<PublicUser>
  ) => Promise<void>;
}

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
      <div className="w-full max-w-[460px] rounded-[24px] bg-white/95 backdrop-blur-md border border-white/80 shadow-[0_24px_70px_rgba(18,18,20,0.18)] p-7 sm:p-9 space-y-6 animate-fade-up">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#FF5800]">
              Portal Access
            </span>
            <h1 className="text-2xl font-extrabold text-[#121214] mt-0.5">
              Sign In to Your Account
            </h1>
            <p className="text-xs text-[#424242] mt-1">
              Admin, Client, Vendor &amp; Accounts teams sign in below.
            </p>
          </div>
          <RentalPortalLogo variant="light" size="sm" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-[#424242] mb-1">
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
                className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#121214] placeholder-gray-400 focus:outline-none transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#424242] mb-1">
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
                className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#121214] placeholder-gray-400 focus:outline-none transition"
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
            className="w-full rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white py-3 text-xs font-bold tracking-wide transition disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-sm"
          >
            <span>{loading ? "Signing In..." : "Sign In to Portal"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-[#424242]">New Corporate Client?</span>
          <Link
            href="/signup"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F4F5F7] hover:bg-[#FFF3ED] border border-[#E5E7EB] hover:border-[#FF5800] px-3.5 py-2 font-bold text-[#121214] hover:text-[#FF5800] transition"
          >
            <span>Register Client Company</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </AuthPageShell>
  );
}
