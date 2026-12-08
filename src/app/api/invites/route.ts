import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const invites = await prisma.bandInvite.findMany({
      where: { email: session.user.email },
      include: { band: { select: { name: true } } }
    });

    return NextResponse.json(invites);
  } catch (error) {
    console.error("Fetch invites error", error);
    return NextResponse.json({ error: "Failed to fetch invites" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { inviteId, action } = (await req.json().catch(() => null)) ?? {};

    if (typeof inviteId !== "string" || !inviteId || inviteId.length > 191 || (action !== "accept" && action !== "decline")) {
      return NextResponse.json({ error: "Invalid request parameters" }, { status: 400 });
    }

    const { id: userId, email } = session.user;
    const outcome = await prisma.$transaction(async (tx) => {
      const invite = await tx.bandInvite.findFirst({ where: { id: inviteId, email } });
      if (!invite) return null;

      const claimed = await tx.bandInvite.deleteMany({ where: { id: invite.id, email } });
      if (!claimed.count) return null;

      if (action === "accept") {
        await tx.bandMember.upsert({
          where: { userId_bandId: { userId, bandId: invite.bandId } },
          create: { userId, bandId: invite.bandId, bandRole: invite.role },
          update: {},
        });
      }
      return invite.bandId;
    });

    if (!outcome) return NextResponse.json({ error: "Invite not found or access denied" }, { status: 404 });
    const response = NextResponse.json({ success: true });
    if (action === "accept") {
      response.cookies.set("activeBandId", outcome, { path: "/", maxAge: 31536000, sameSite: "lax" });
    }
    return response;
  } catch (error) {
    console.error("Process invite error", error);
    return NextResponse.json({ error: "Failed to process invite" }, { status: 500 });
  }
}
