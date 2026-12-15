import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const where =
    user.role === "ADMIN"
      ? {}
      : user.role === "CLIENT"
      ? {
          OR: [
            { targetUserId: user.id },
            { targetRole: "CLIENT", targetUserId: null },
          ],
        }
      : {
          OR: [{ targetUserId: user.id }, { targetRole: user.role }],
        };

  const notifications = await prisma.inAppNotification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 40,
  });

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      ...n,
      targetRole: n.targetRole ?? undefined,
      targetUserId: n.targetUserId ?? undefined,
      caseId: n.caseId ?? undefined,
      linkTab: n.linkTab ?? undefined,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadCount: notifications.filter((n) => !n.isRead).length,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    markAll?: boolean;
  };

  if (body.markAll) {
    await prisma.inAppNotification.updateMany({
      where:
        user.role === "ADMIN"
          ? { isRead: false }
          : {
              isRead: false,
              OR: [{ targetUserId: user.id }, { targetRole: user.role }],
            },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.id) {
    await prisma.inAppNotification
      .update({
        where: { id: body.id },
        data: { isRead: true },
      })
      .catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
