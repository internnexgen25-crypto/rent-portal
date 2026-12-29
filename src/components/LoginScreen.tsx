"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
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

type AuthViewMode = "LOGIN" | "FORGOT_REQUEST" | "FORGOT_VERIFY";

export function LoginScreen({ onAuthenticateWithShutter }: LoginScreenProps) {
  const [mode, setMode] = useState<AuthViewMode>("LOGIN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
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

  const switchMode = async (next: AuthViewMode) => {
    setError(null);
    setSuccessMsg(null);
    setMode(next);
    if (next === "LOGIN" || next === "FORGOT_REQUEST") {
      await refreshCaptcha();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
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

  const handleSendResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_OTP",
          email: email.trim(),
          captchaToken,
          captchaAnswer: captchaAnswer.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send password reset OTP.");
        await refreshCaptcha();
        return;
      }
      setSuccessMsg(
        data.message || `6-digit OTP sent to ${email.trim()}. Valid 10 mins.`
      );
      setOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setMode("FORGOT_VERIFY");
    } catch {
      setError("Unable to reach server while sending OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match. Re-enter identically.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_PASSWORD",
          email: email.trim(),
          otp: otp.trim(),
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid OTP or password reset failed.");
        return;
      }
      setPassword("");
      setOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setMode("LOGIN");
      setSuccessMsg(
        data.message || "Password reset cleanly! Sign in with your new password."
      );
      await refreshCaptcha();
    } catch {
      setError("Unable to reach server while resetting password.");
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
              {mode === "LOGIN" ? "Portal Access" : "Account Recovery"}
            </span>
            <h1 className="text-2xl font-extrabold text-[#121214] mt-0.5">
              {mode === "LOGIN"
                ? "Sign In to Your Account"
                : mode === "FORGOT_REQUEST"
                ? "Forgot Password?"
                : "Verify Email OTP"}
            </h1>
            <p className="text-xs text-[#424242] mt-1">
              {mode === "LOGIN"
                ? "Admin, Client, Vendor & Accounts teams sign in below."
                : mode === "FORGOT_REQUEST"
                ? "Enter your registered email to receive a 6-digit verification OTP."
                : `Enter the 6-digit OTP sent to ${email.trim()} and choose a new password.`}
            </p>
          </div>
          <RentalPortalLogo variant="light" size="sm" />
        </div>

        {successMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-[11px] font-semibold text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === "LOGIN" && (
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
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-semibold text-[#424242]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => void switchMode("FORGOT_REQUEST")}
                  className="text-[11px] font-bold text-[#FF5800] hover:text-[#E04E00] hover:underline transition"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-10 py-2.5 text-xs font-semibold text-[#121214] placeholder-gray-400 focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1 rounded"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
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
        )}

        {mode === "FORGOT_REQUEST" && (
          <form onSubmit={handleSendResetOtp} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#424242] mb-1">
                Registered Email Address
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
              <KeyRound className="w-4 h-4" />
              <span>{loading ? "Sending OTP..." : "Send Email OTP"}</span>
            </button>

            <button
              type="button"
              onClick={() => void switchMode("LOGIN")}
              className="w-full rounded-xl border border-[#E5E7EB] hover:bg-[#F4F5F7] py-2.5 text-xs font-bold text-[#424242] inline-flex items-center justify-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </form>
        )}

        {mode === "FORGOT_VERIFY" && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#424242] mb-1">
                6-Digit Email OTP
              </label>
              <div className="relative">
                <ShieldCheck className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-mono tracking-widest font-bold text-[#121214] placeholder-gray-400 focus:outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#424242] mb-1">
                New Password (min 6 chars)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type={showNewPassword ? "text" : "password"}
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-10 py-2.5 text-xs font-semibold text-[#121214] placeholder-gray-400 focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1 rounded"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#424242] mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type={showConfirmPassword ? "text" : "password"}
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white pl-10 pr-10 py-2.5 text-xs font-semibold text-[#121214] placeholder-gray-400 focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1 rounded"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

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
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {loading ? "Resetting Password..." : "Verify OTP & Reset Password"}
              </span>
            </button>

            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => void switchMode("FORGOT_REQUEST")}
                className="font-bold text-[#FF5800] hover:underline"
              >
                Resend OTP
              </button>
              <button
                type="button"
                onClick={() => void switchMode("LOGIN")}
                className="font-semibold text-[#424242] hover:text-[#121214]"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        )}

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
