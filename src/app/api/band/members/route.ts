import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { BandInvite, Prisma } from "@prisma/client";


import { getBandContext } from "@/lib/band-context";
import { normalizeEmail } from "@/lib/password-reset";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (!bandMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const members = await prisma.bandMember.findMany({
    where: { bandId: bandMember.bandId },
    include: { user: { select: { id: true, name: true, email: true, phone: true, role: true } } }
  });

  let pendingInvites: BandInvite[] = [];
  if (bandMember.bandRole === "ADMIN") {
    pendingInvites = await prisma.bandInvite.findMany({
      where: { bandId: bandMember.bandId }
    });
  }

  return NextResponse.json({ 
    members, 
    pendingInvites,
    bandName: bandMember.band.name,
    bandDescription: bandMember.band.description || ""
  });
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const currentUserContext = await getBandContext(session.user.id);
  if (!currentUserContext) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const { memberId, role, instrument } = (await req.json().catch(() => null)) ?? {};
    if (typeof memberId !== "string" || !memberId || memberId.length > 191 ||
        (role !== undefined && role !== "ADMIN" && role !== "MUSICIAN") ||
        (instrument != null && (typeof instrument !== "string" || instrument.length > 191))) {
      return NextResponse.json({ error: "Check the member, role and instrument." }, { status: 400 });
    }

    return await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Band WHERE id = ${currentUserContext.bandId} FOR UPDATE`;
    const current = await tx.bandMember.findUnique({ where: { id: currentUserContext.id } });
    if (!current) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const targetMember = await tx.bandMember.findUnique({
      where: { id: memberId }
    });

    if (!targetMember || targetMember.bandId !== currentUserContext.bandId) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const updateData: Prisma.BandMemberUpdateInput = {};

    // Only admins can change roles, and they cannot change their own role here
    if (role && role !== targetMember.bandRole) {
      if (current.bandRole !== "ADMIN") {
        return NextResponse.json({ error: "Only admins can change roles" }, { status: 403 });
      }
      if (targetMember.userId === session.user.id) {
        return NextResponse.json({ error: "Cannot change your own role" }, { status: 400 });
      }
      updateData.bandRole = role;
    }

    // Admins can change anyone's instrument, or users can change their own
    if (instrument !== undefined) {
      if (current.bandRole === "ADMIN" || targetMember.userId === session.user.id) {
        updateData.instrument = instrument?.trim() || null;
      } else {
        return NextResponse.json({ error: "Cannot change another member's instrument" }, { status: 403 });
      }
    }

    if (Object.keys(updateData).length > 0) {
      const updated = await tx.bandMember.update({
        where: { id: memberId },
        data: updateData
      });
      return NextResponse.json({ success: true, member: updated });
    }

    return NextResponse.json({ success: true, member: targetMember });
    });
  } catch (error) {
    console.error("Update member error", error);
    return NextResponse.json({ error: "Failed to update member" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const adminContext = await getBandContext(session.user.id, true);
  if (!adminContext) return NextResponse.json({ error: "Forbidden - Admins only" }, { status: 403 });

  try {
    const body = await req.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    const role = body?.role;

    if (!email || (role !== undefined && role !== "ADMIN" && role !== "MUSICIAN")) {
      return NextResponse.json({ error: "Enter a valid email and role." }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { email }
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User must be registered on GigSpot first." }, { status: 400 });
    }
    const existingInvite = await prisma.bandInvite.findUnique({
      where: { email_bandId: { email, bandId: adminContext.bandId } }
    });

    if (existingInvite) {
      return NextResponse.json({ error: "An invite for this email is already pending." }, { status: 400 });
    }

    // Check if the user is already in the band (if they exist)
    if (targetUser) {
      const existingMember = await prisma.bandMember.findUnique({
        where: {
          userId_bandId: {
            userId: targetUser.id,
            bandId: adminContext.bandId
          }
        }
      });
      if (existingMember) {
        return NextResponse.json({ error: "User is already in the band." }, { status: 400 });
      }
    }

    const newInvite = await prisma.bandInvite.create({
      data: {
        email,
        bandId: adminContext.bandId,
        role: role === "ADMIN" ? "ADMIN" : "MUSICIAN"
      }
    });

    return NextResponse.json({ success: true, pendingInvite: newInvite }, { status: 201 });
  } catch (error) {
    console.error("Invite error", error);
    return NextResponse.json({ error: "Failed to invite member" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const adminContext = await getBandContext(session.user.id, true);
  if (!adminContext) return NextResponse.json({ error: "Forbidden - Admins only" }, { status: 403 });

  try {
    const { userId, inviteId } = (await req.json().catch(() => null)) ?? {};
    if ((typeof userId !== "string" || !userId || userId.length > 191) &&
        (typeof inviteId !== "string" || !inviteId || inviteId.length > 191)) {
      return NextResponse.json({ error: "Provide a member or invite." }, { status: 400 });
    }

    if (typeof inviteId === "string" && inviteId.length > 0 && inviteId.length <= 191) {
      // Delete a pending invite
      await prisma.bandInvite.deleteMany({
        where: { id: inviteId, bandId: adminContext.bandId }
      });
      return NextResponse.json({ success: true });
    }

    if (typeof userId === "string" && userId.length > 0 && userId.length <= 191) {
      if (userId === session.user.id) {
        return NextResponse.json({ error: "You cannot remove yourself" }, { status: 400 });
      }

      return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Band WHERE id = ${adminContext.bandId} FOR UPDATE`;
      const current = await tx.bandMember.findUnique({ where: { id: adminContext.id } });
      if (current?.bandRole !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const removed = await tx.bandMember.deleteMany({
        where: {
          userId, bandId: adminContext.bandId
        }
      });

      if (!removed.count) return NextResponse.json({ error: "Member not found" }, { status: 404 });
      // Send kick notification
      await tx.notification.create({
        data: {
          userId,
          title: "Removed from Band",
          message: `You have been removed from ${adminContext.band.name} by an admin.`
        }
      });

      return NextResponse.json({ success: true });
      });
    }

    return NextResponse.json({ error: "Provide a member or invite." }, { status: 400 });
  } catch (error) {
    console.error("Remove error", error);
    return NextResponse.json({ error: "Failed to remove member" }, { status: 500 });
  }
}


