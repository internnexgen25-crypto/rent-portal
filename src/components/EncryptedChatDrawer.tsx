"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  CheckCheck,
  Lock,
  MessageSquareLock,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { NegotiationCase, PublicUser } from "@/types/portal";
import { PortalModal } from "./PortalModal";

interface ChatMessageItem {
  id: string;
  channel: "CLIENT_ADMIN" | "VENDOR_ADMIN";
  senderId: string;
  senderRole: string;
  senderName: string;
  propertyCode: string;
  caseId?: string;
  text: string;
  isMine: boolean;
  isRead: boolean;
  createdAt: string;
}

interface ChatThreadSummary {
  channel: "CLIENT_ADMIN" | "VENDOR_ADMIN";
  peerId: string;
  peerName: string;
  peerEmail: string;
  peerRole: "CLIENT" | "VENDOR";
  unreadCount: number;
  messageCount: number;
  lastMessagePreview: string;
  lastAt: string | null;
}

interface EncryptedChatDrawerProps {
  user: PublicUser;
  cases: NegotiationCase[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onUnreadChange?: (count: number) => void;
}

export function EncryptedChatDrawer({
  user,
  cases,
  open: controlledOpen,
  onOpenChange,
  onUnreadChange,
}: EncryptedChatDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (v: boolean) => {
    setInternalOpen(v);
    onOpenChange?.(v);
  };

  const [adminTab, setAdminTab] = useState<"ALL" | "CLIENT_ADMIN" | "VENDOR_ADMIN">(
    "ALL"
  );
  const [selectedChannel, setSelectedChannel] = useState<
    "CLIENT_ADMIN" | "VENDOR_ADMIN"
  >(user.role === "VENDOR" ? "VENDOR_ADMIN" : "CLIENT_ADMIN");
  const [selectedPeerId, setSelectedPeerId] = useState<string>("");
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [peerLabel, setPeerLabel] = useState("Rental Portal Admin Desk");
  const [text, setText] = useState("");
  const [taggedCaseId, setTaggedCaseId] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadChat = useCallback(
    async (markAsRead = false) => {
      if (user.role === "ACCOUNTS") return;
      try {
        const params = new URLSearchParams();
        if (user.role === "ADMIN" && selectedPeerId) {
          params.set("channel", selectedChannel);
          params.set("peerId", selectedPeerId);
        }
        const url = `/api/chat${params.toString() ? `?${params.toString()}` : ""}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setThreads(data.threads || []);
        setMessages(data.messages || []);
        setUnreadCount(data.unreadCount || 0);
        onUnreadChange?.(data.unreadCount || 0);
        if (data.peerLabel) setPeerLabel(data.peerLabel);
        if (user.role === "ADMIN" && !selectedPeerId && data.peerId) {
          setSelectedChannel(data.channel);
          setSelectedPeerId(data.peerId);
        }
        if (markAsRead) {
          const targetChannel =
            user.role === "ADMIN" ? data.channel || selectedChannel : undefined;
          const targetPeer =
            user.role === "ADMIN" ? data.peerId || selectedPeerId : undefined;
          if (user.role !== "ADMIN" || targetPeer) {
            await fetch("/api/chat", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                channel: targetChannel,
                peerId: targetPeer,
              }),
            }).catch(() => null);
          }
        }
      } catch {
        // silent background poll failure
      }
    },
    [user.role, selectedChannel, selectedPeerId, onUnreadChange]
  );

  useEffect(() => {
    void loadChat(isOpen);
    const ms = isOpen ? 5000 : 15000;
    const timer = setInterval(() => {
      void loadChat(isOpen);
    }, ms);
    return () => clearInterval(timer);
  }, [isOpen, loadChat]);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  if (user.role === "ACCOUNTS") return null;

  const visibleThreads = threads.filter((t) =>
    adminTab === "ALL" ? true : t.channel === adminTab
  );

  const selectableCases =
    user.role === "ADMIN" && selectedPeerId
      ? cases.filter((c) =>
          selectedChannel === "CLIENT_ADMIN"
            ? c.clientUserId === selectedPeerId
            : c.assignedVendorId === selectedPeerId
        )
      : cases;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setError(null);
    setSending(true);
    try {
      const matchedCase = cases.find((c) => c.id === taggedCaseId);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: user.role === "ADMIN" ? selectedChannel : undefined,
          recipientUserId: user.role === "ADMIN" ? selectedPeerId : undefined,
          message: trimmed,
          caseId: matchedCase?.id || undefined,
          propertyCode: matchedCase?.propertyCode || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send encrypted message.");
        return;
      }
      setText("");
      setTaggedCaseId("");
      await loadChat(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Floating Encrypted Chat Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 lg:bottom-6 right-5 z-40 rounded-full bg-[#121214] hover:bg-[#1B1319] text-white pl-4 pr-5 py-3 shadow-[0_14px_35px_rgba(18,18,20,0.28)] border border-white/15 inline-flex items-center gap-2.5 transition-all duration-200 hover:scale-[1.03] group"
        >
          <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-[#FF5800] text-white">
            <MessageSquareLock className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-extrabold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </span>
          <div className="text-left">
            <div className="text-xs font-extrabold leading-tight flex items-center gap-1">
              Encrypted Chat
              <Lock className="w-3 h-3 text-emerald-400" />
            </div>
            <div className="text-[10px] text-[#FFAC80] leading-tight">
              {user.role === "CLIENT"
                ? "Client ↔ Admin Private"
                : user.role === "VENDOR"
                ? "Vendor ↔ Admin Private"
                : `${threads.length} Private Thread(s)`}
            </div>
          </div>
        </button>
      )}

      {/* Encrypted Chat Slide-Over Drawer */}
      {isOpen && (
        <PortalModal>
          <div className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[2px] flex justify-end">
            <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-[#121214] via-[#1B1319] to-[#121214] text-white px-5 py-4 flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FF5800] text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold truncate">
                      {user.role === "ADMIN"
                        ? `Encrypted Chat — ${peerLabel}`
                        : "Encrypted Direct Desk"}
                    </h3>
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 px-2 py-0.5 text-[9.5px] font-bold inline-flex items-center gap-1 shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      AES-256-GCM
                    </span>
                  </div>
                  <p className="text-[11px] text-white/70 truncate">
                    {user.role === "CLIENT"
                      ? "Strictly isolated Client ↔ Admin channel (Vendors never see this chat)"
                      : user.role === "VENDOR"
                      ? "Strictly isolated Vendor ↔ Admin channel (Clients never see this chat)"
                      : "Isolated Client ↔ Admin & Vendor ↔ Admin encrypted threads"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadChat(true)}
                  title="Sync Encrypted Messages"
                  className="p-2 rounded-lg hover:bg-white/15 text-white/80 hover:text-white transition"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-lg hover:bg-white/15 text-white/80 hover:text-white transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 flex min-h-0">
              {user.role === "ADMIN" && (
                <div className="w-60 sm:w-64 border-r border-[#E5E7EB] bg-[#F8F9FA] flex flex-col shrink-0">
                  <div className="p-2.5 border-b border-[#E5E7EB] flex gap-1">
                    {[
                      { id: "ALL" as const, label: "All" },
                      { id: "CLIENT_ADMIN" as const, label: "Clients" },
                      { id: "VENDOR_ADMIN" as const, label: "Vendors" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setAdminTab(t.id)}
                        className={`flex-1 rounded-lg py-1.5 text-[10.5px] font-bold transition ${
                          adminTab === t.id
                            ? "bg-[#121214] text-white"
                            : "bg-white text-[#424242] hover:bg-[#FFF3ED]"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB]">
                    {visibleThreads.length === 0 ? (
                      <div className="p-4 text-xs text-gray-500 text-center">
                        No active conversations found.
                      </div>
                    ) : (
                      visibleThreads.map((t) => {
                        const active =
                          selectedChannel === t.channel &&
                          selectedPeerId === t.peerId;
                        return (
                          <button
                            key={`${t.channel}-${t.peerId}`}
                            type="button"
                            onClick={() => {
                              setSelectedChannel(t.channel);
                              setSelectedPeerId(t.peerId);
                            }}
                            className={`w-full text-left p-3 transition ${
                              active
                                ? "bg-white border-l-4 border-[#FF5800]"
                                : "hover:bg-white/70"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                                  t.peerRole === "CLIENT"
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-orange-50 text-[#FF5800]"
                                }`}
                              >
                                {t.peerRole}
                              </span>
                              {t.unreadCount > 0 && (
                                <span className="min-w-4 h-4 px-1 rounded-full bg-[#FF5800] text-white text-[9px] font-extrabold flex items-center justify-center">
                                  {t.unreadCount}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-extrabold text-[#121214] truncate mt-1">
                              {t.peerName}
                            </div>
                            <div className="text-[10.5px] text-gray-500 truncate mt-0.5">
                              {t.lastMessagePreview}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Messages Column */}
              <div className="flex-1 flex flex-col min-w-0 bg-white">
                <div
                  ref={scrollRef}
                  className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAFAFB]"
                >
                  <div className="text-center py-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[10px] font-bold text-emerald-800">
                      <Lock className="w-3 h-3" />
                      Messages are encrypted at rest with unique AES-256-GCM IV + AuthTag
                    </span>
                  </div>

                  {messages.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <Users className="w-8 h-8 text-gray-300 mx-auto" />
                      <div className="text-xs font-bold text-[#121214]">
                        No messages yet in this private thread
                      </div>
                      <p className="text-[11px] text-gray-500 max-w-xs mx-auto">
                        Send an encrypted message below to discuss lease renewals, rent targets, or approvals securely.
                      </p>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          m.isMine ? "items-end" : "items-start"
                        }`}
                      >
                        <div className="text-[10px] font-semibold text-gray-500 mb-1 px-1 flex items-center gap-1.5">
                          <span>{m.isMine ? "You" : m.senderName}</span>
                          {m.propertyCode && (
                            <span className="rounded bg-[#FFF3ED] border border-[#FFAC80] text-[#FF5800] font-mono px-1.5 py-0.2 font-bold">
                              {m.propertyCode}
                            </span>
                          )}
                        </div>
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                            m.isMine
                              ? "bg-[#121214] text-white rounded-br-sm"
                              : "bg-white border border-[#E5E7EB] text-[#121214] rounded-bl-sm"
                          }`}
                        >
                          <div className="whitespace-pre-wrap break-words">
                            {m.text}
                          </div>
                          <div
                            className={`mt-1 text-[9.5px] flex items-center justify-end gap-1 ${
                              m.isMine ? "text-white/60" : "text-gray-400"
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {m.isMine &&
                              (m.isRead ? (
                                <CheckCheck className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Check className="w-3 h-3" />
                              ))}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleSend}
                  className="p-3.5 border-t border-[#E5E7EB] bg-white space-y-2.5 shrink-0"
                >
                  {error && (
                    <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-[11px] font-semibold text-red-700">
                      {error}
                    </div>
                  )}

                  {selectableCases.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-[#FF5800] shrink-0" />
                      <select
                        value={taggedCaseId}
                        onChange={(e) => setTaggedCaseId(e.target.value)}
                        className="flex-1 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] px-2.5 py-1.5 text-[11px] font-semibold text-[#121214] focus:outline-none"
                      >
                        <option value="">
                          Tag a Store / Site (optional)
                        </option>
                        {selectableCases.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.propertyCode} — {c.clientName} ({c.city})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (text.trim() && !sending) {
                            void handleSend(e);
                          }
                        }
                      }}
                      placeholder={
                        user.role === "ADMIN" && !selectedPeerId
                          ? "Select a Client or Vendor thread on the left..."
                          : "Write an encrypted message... (Enter to send)"
                      }
                      disabled={user.role === "ADMIN" && !selectedPeerId}
                      className="flex-1 rounded-xl bg-[#F4F5F7] border border-transparent focus:border-[#FF5800] focus:bg-white px-3.5 py-2.5 text-xs font-medium text-[#121214] placeholder-gray-400 focus:outline-none resize-none"
                    />
                    <button
                      type="submit"
                      disabled={
                        sending ||
                        !text.trim() ||
                        (user.role === "ADMIN" && !selectedPeerId)
                      }
                      className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-3 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50 shrink-0 shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sending ? "..." : "Send"}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
        </PortalModal>
      )}
    </>
  );
}
