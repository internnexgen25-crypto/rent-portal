import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptChatMessage, encryptChatMessage } from "@/lib/chatCrypto";

const PostChatSchema = z.object({
  channel: z.enum(["CLIENT_ADMIN", "VENDOR_ADMIN"]).optional(),
  recipientUserId: z.string().trim().optional(),
  message: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(4000, "Message exceeds 4,000 characters."),
  caseId: z.string().trim().optional(),
  propertyCode: z.string().trim().optional(),
});

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role === "ACCOUNTS") {
    return NextResponse.json(
      { error: "Encrypted chat is scoped to Client-Admin and Vendor-Admin channels." },
      { status: 403 }
    );
  }

  const reqChannel = req.nextUrl.searchParams.get("channel") as
    | "CLIENT_ADMIN"
    | "VENDOR_ADMIN"
    | null;
  const reqPeerId = req.nextUrl.searchParams.get("peerId");

  if (user.role === "CLIENT") {
    const rows = await prisma.encryptedChatMessage.findMany({
      where: {
        channel: "CLIENT_ADMIN",
        clientUserId: user.id,
      },
      orderBy: { createdAt: "asc" },
      take: 250,
    });

    const unreadCount = rows.filter(
      (m) => m.senderRole === "ADMIN" && !m.readByPeer
    ).length;

    return NextResponse.json({
      channel: "CLIENT_ADMIN",
      peerLabel: "Rental Portal Admin Desk",
      encryption: "AES-256-GCM",
      unreadCount,
      threads: [],
      messages: rows.map((m) => ({
        id: m.id,
        channel: m.channel,
        senderId: m.senderId,
        senderRole: m.senderRole,
        senderName: m.senderName,
        propertyCode: m.propertyCode,
        caseId: m.caseId ?? undefined,
        text: decryptChatMessage({
          cipherText: m.cipherText,
          iv: m.iv,
          authTag: m.authTag,
        }),
        isMine: m.senderId === user.id,
        isRead: m.senderRole === "ADMIN" ? m.readByPeer : m.readByAdmin,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  }

  if (user.role === "VENDOR") {
    const rows = await prisma.encryptedChatMessage.findMany({
      where: {
        channel: "VENDOR_ADMIN",
        vendorUserId: user.id,
      },
      orderBy: { createdAt: "asc" },
      take: 250,
    });

    const unreadCount = rows.filter(
      (m) => m.senderRole === "ADMIN" && !m.readByPeer
    ).length;

    return NextResponse.json({
      channel: "VENDOR_ADMIN",
      peerLabel: "Rental Portal Admin Desk",
      encryption: "AES-256-GCM",
      unreadCount,
      threads: [],
      messages: rows.map((m) => ({
        id: m.id,
        channel: m.channel,
        senderId: m.senderId,
        senderRole: m.senderRole,
        senderName: m.senderName,
        propertyCode: m.propertyCode,
        caseId: m.caseId ?? undefined,
        text: decryptChatMessage({
          cipherText: m.cipherText,
          iv: m.iv,
          authTag: m.authTag,
        }),
        isMine: m.senderId === user.id,
        isRead: m.senderRole === "ADMIN" ? m.readByPeer : m.readByAdmin,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  }

  // ADMIN: sees isolated Client-Admin and Vendor-Admin threads
  const [clients, vendors, allMessages] = await Promise.all([
    prisma.user.findMany({
      where: { role: "CLIENT", active: true },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "VENDOR", active: true },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
    prisma.encryptedChatMessage.findMany({
      orderBy: { createdAt: "asc" },
      take: 1000,
    }),
  ]);

  const threads = [
    ...clients.map((cl) => {
      const msgs = allMessages.filter(
        (m) => m.channel === "CLIENT_ADMIN" && m.clientUserId === cl.id
      );
      const last = msgs[msgs.length - 1];
      const unread = msgs.filter(
        (m) => m.senderRole !== "ADMIN" && !m.readByAdmin
      ).length;
      return {
        channel: "CLIENT_ADMIN" as const,
        peerId: cl.id,
        peerName: cl.name,
        peerEmail: cl.email,
        peerRole: "CLIENT" as const,
        unreadCount: unread,
        messageCount: msgs.length,
        lastMessagePreview: last
          ? decryptChatMessage({
              cipherText: last.cipherText,
              iv: last.iv,
              authTag: last.authTag,
            }).slice(0, 60)
          : "No encrypted messages yet",
        lastAt: last?.createdAt.toISOString() ?? null,
      };
    }),
    ...vendors.map((vd) => {
      const msgs = allMessages.filter(
        (m) => m.channel === "VENDOR_ADMIN" && m.vendorUserId === vd.id
      );
      const last = msgs[msgs.length - 1];
      const unread = msgs.filter(
        (m) => m.senderRole !== "ADMIN" && !m.readByAdmin
      ).length;
      return {
        channel: "VENDOR_ADMIN" as const,
        peerId: vd.id,
        peerName: vd.name,
        peerEmail: vd.email,
        peerRole: "VENDOR" as const,
        unreadCount: unread,
        messageCount: msgs.length,
        lastMessagePreview: last
          ? decryptChatMessage({
              cipherText: last.cipherText,
              iv: last.iv,
              authTag: last.authTag,
            }).slice(0, 60)
          : "No encrypted messages yet",
        lastAt: last?.createdAt.toISOString() ?? null,
      };
    }),
  ].sort((a, b) => {
    if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount;
    if (a.lastAt && b.lastAt) return b.lastAt.localeCompare(a.lastAt);
    if (a.lastAt) return -1;
    if (b.lastAt) return 1;
    return a.peerName.localeCompare(b.peerName);
  });

  const activeThread =
    (reqChannel && reqPeerId
      ? threads.find((t) => t.channel === reqChannel && t.peerId === reqPeerId)
      : null) || threads[0] || null;

  const activeMessages = activeThread
    ? allMessages
        .filter((m) =>
          activeThread.channel === "CLIENT_ADMIN"
            ? m.channel === "CLIENT_ADMIN" && m.clientUserId === activeThread.peerId
            : m.channel === "VENDOR_ADMIN" && m.vendorUserId === activeThread.peerId
        )
        .map((m) => ({
          id: m.id,
          channel: m.channel,
          senderId: m.senderId,
          senderRole: m.senderRole,
          senderName: m.senderName,
          propertyCode: m.propertyCode,
          caseId: m.caseId ?? undefined,
          text: decryptChatMessage({
            cipherText: m.cipherText,
            iv: m.iv,
            authTag: m.authTag,
          }),
          isMine: m.senderRole === "ADMIN",
          isRead: m.senderRole === "ADMIN" ? m.readByPeer : m.readByAdmin,
          createdAt: m.createdAt.toISOString(),
        }))
    : [];

  return NextResponse.json({
    channel: activeThread?.channel ?? "CLIENT_ADMIN",
    peerId: activeThread?.peerId ?? null,
    peerLabel: activeThread?.peerName ?? "Select Conversation",
    encryption: "AES-256-GCM",
    unreadCount: threads.reduce((s, t) => s + t.unreadCount, 0),
    threads,
    messages: activeMessages,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "ACCOUNTS") {
    return NextResponse.json(
      { error: "Accounts role cannot use encrypted negotiation channels." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = PostChatSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid chat payload." },
      { status: 400 }
    );
  }

  let channel: "CLIENT_ADMIN" | "VENDOR_ADMIN" = "CLIENT_ADMIN";
  let clientUserId: string | null = null;
  let vendorUserId: string | null = null;

  if (user.role === "CLIENT") {
    channel = "CLIENT_ADMIN";
    clientUserId = user.id;
  } else if (user.role === "VENDOR") {
    channel = "VENDOR_ADMIN";
    vendorUserId = user.id;
  } else {
    // ADMIN strictly routes to either CLIENT_ADMIN or VENDOR_ADMIN
    if (!parsed.data.channel || !parsed.data.recipientUserId) {
      return NextResponse.json(
        { error: "Select a valid Client or Vendor recipient." },
        { status: 400 }
      );
    }
    const target = await prisma.user.findUnique({
      where: { id: parsed.data.recipientUserId },
      select: { id: true, role: true, active: true },
    });
    if (!target || !target.active) {
      return NextResponse.json(
        { error: "Recipient user not found." },
        { status: 404 }
      );
    }
    if (parsed.data.channel === "CLIENT_ADMIN" && target.role === "CLIENT") {
      channel = "CLIENT_ADMIN";
      clientUserId = target.id;
    } else if (
      parsed.data.channel === "VENDOR_ADMIN" &&
      target.role === "VENDOR"
    ) {
      channel = "VENDOR_ADMIN";
      vendorUserId = target.id;
    } else {
      return NextResponse.json(
        { error: "Channel does not match recipient role (Client-Admin / Vendor-Admin isolation enforced)." },
        { status: 403 }
      );
    }
  }

  const encrypted = encryptChatMessage(parsed.data.message);
  const created = await prisma.encryptedChatMessage.create({
    data: {
      channel,
      clientUserId,
      vendorUserId,
      caseId: parsed.data.caseId || null,
      propertyCode: parsed.data.propertyCode || "",
      senderId: user.id,
      senderRole: user.role,
      senderName: user.name,
      cipherText: encrypted.cipherText,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: 1,
      readByAdmin: user.role === "ADMIN",
      readByPeer: user.role !== "ADMIN",
    },
  });

  // Notify recipient cleanly in-app (without leaking plaintext in notifications!)
  if (user.role === "ADMIN") {
    const targetUserId = clientUserId || vendorUserId;
    if (targetUserId) {
      await prisma.inAppNotification
        .create({
          data: {
            targetRole: channel === "CLIENT_ADMIN" ? "CLIENT" : "VENDOR",
            targetUserId,
            caseId: parsed.data.caseId || null,
            title: `New Encrypted Message from Admin`,
            message: parsed.data.propertyCode
              ? `AES-256 encrypted message regarding store ${parsed.data.propertyCode}. Open Encrypted Chat to view.`
              : "You have a new AES-256 encrypted message from Rental Portal Admin Desk.",
            category: "INFO",
            linkTab: "chat",
          },
        })
        .catch(() => null);
    }
  } else {
    await prisma.inAppNotification
      .create({
        data: {
          targetRole: "ADMIN",
          caseId: parsed.data.caseId || null,
          title: `Encrypted Chat (${user.role}): ${user.name}`,
          message: parsed.data.propertyCode
            ? `New AES-256 encrypted message regarding store ${parsed.data.propertyCode}.`
            : `New AES-256 encrypted message in ${channel.replace("_", " ↔ ")} channel.`,
          category: "INFO",
        },
      })
      .catch(() => null);
  }

  return NextResponse.json({
    ok: true,
    message: {
      id: created.id,
      channel: created.channel,
      senderId: created.senderId,
      senderRole: created.senderRole,
      senderName: created.senderName,
      propertyCode: created.propertyCode,
      caseId: created.caseId ?? undefined,
      text: parsed.data.message,
      isMine: true,
      isRead: true,
      createdAt: created.createdAt.toISOString(),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    channel?: "CLIENT_ADMIN" | "VENDOR_ADMIN";
    peerId?: string;
  };

  if (user.role === "CLIENT") {
    await prisma.encryptedChatMessage.updateMany({
      where: {
        channel: "CLIENT_ADMIN",
        clientUserId: user.id,
        senderRole: "ADMIN",
        readByPeer: false,
      },
      data: { readByPeer: true },
    });
  } else if (user.role === "VENDOR") {
    await prisma.encryptedChatMessage.updateMany({
      where: {
        channel: "VENDOR_ADMIN",
        vendorUserId: user.id,
        senderRole: "ADMIN",
        readByPeer: false,
      },
      data: { readByPeer: true },
    });
  } else if (user.role === "ADMIN" && body.channel && body.peerId) {
    await prisma.encryptedChatMessage.updateMany({
      where: {
        channel: body.channel,
        ...(body.channel === "CLIENT_ADMIN"
          ? { clientUserId: body.peerId }
          : { vendorUserId: body.peerId }),
        senderRole: { not: "ADMIN" },
        readByAdmin: false,
      },
      data: { readByAdmin: true },
    });
  }

  return NextResponse.json({ ok: true });
}
