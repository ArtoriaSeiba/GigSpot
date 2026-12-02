import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { gigDateKey } from "@/lib/gig-calendar";
import { prisma } from "@/lib/prisma";
import { taskAssigneeIds } from "@/lib/utils";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const summary = new URL(req.url).searchParams.has("summary");

  const [myBands, active, myInvites, notifications] = await Promise.all([
    prisma.bandMember.findMany({
      where: { userId },
      select: { bandId: true, bandRole: true, band: { select: { name: true, _count: { select: { members: true } } } } },
    }),
    getBandContext(userId),
    summary ? [] : prisma.bandInvite.findMany({
      where: { email: session.user.email ?? "" },
      include: { band: { select: { name: true } } },
    }),
    summary ? [] : prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);

  const bandIds = myBands.map(({ bandId }) => bandId);
  const [nextGigs, openTasks, members, songs, gear] = await Promise.all([
    bandIds.length ? prisma.gig.findMany({
      where: { bandId: { in: bandIds }, date: { gte: new Date(gigDateKey(new Date())) } },
      orderBy: { date: "asc" },
      take: summary ? 1 : 5,
      include: { band: { select: { name: true } } },
    }) : [],
    active ? prisma.task.findMany({
      where: {
        bandId: active.bandId,
        status: { not: "COMPLETED" },
        ...(active.bandRole === "ADMIN" ? {} : { assignedTo: { contains: userId } }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { band: { select: { name: true } } },
    }) : [],
    active ? prisma.bandMember.findMany({
      where: { bandId: active.bandId },
      select: { userId: true, user: { select: { name: true } } },
    }) : [],
    active ? prisma.song.count({ where: { bandId: active.bandId } }) : 0,
    active ? prisma.gear.count({ where: { bandId: active.bandId } }) : 0,
  ]);

  const names = new Map(members.map(({ userId, user }) => [userId, user.name]));
  const recentTasks = openTasks.flatMap((task) => {
    const assignees = taskAssigneeIds(task.assignedTo);
    if (active?.bandRole !== "ADMIN" && !assignees.includes(userId)) return [];
    const assignedName = assignees.length ? assignees.map((id) => names.get(id) ?? "Unknown User").join(", ") : null;
    return [summary ? { id: task.id, title: task.title, status: task.status, assignedName } : { ...task, assignedName }];
  });

  return NextResponse.json({
    hasBand: bandIds.length > 0,
    bands: myBands.map((b) => ({ id: b.bandId, name: b.band.name, role: b.bandRole, memberCount: b.band._count.members })),
    activeBandId: active?.bandId,
    myInvites,
    notifications,
    nextGigs: summary ? nextGigs.map(({ id, bandId, title, date, venue, band }) => ({ id, bandId, title, date, venue, band })) : nextGigs,
    recentTasks,
    totalStats: { members: members.length, songs, gear },
  });
}
