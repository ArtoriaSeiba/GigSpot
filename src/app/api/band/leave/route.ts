import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (typeof body?.bandId !== "string" || !body.bandId || body.bandId.length > 191)
    return NextResponse.json({ error: "Choose a band first." }, { status: 400 });
  const context = await getBandContext(userId);
  if (!context || context.bandId !== body.bandId)
    return NextResponse.json({ error: "You are not a member of the selected band." }, { status: 403 });
  const bandId = context.bandId;
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Band WHERE id = ${bandId} FOR UPDATE`;
      const member = await tx.bandMember.findUnique({ where: { userId_bandId: { userId, bandId } } });
      if (!member) return 403;
      if (member.bandRole === "ADMIN" && await tx.bandMember.count({ where: { bandId, bandRole: "ADMIN" } }) <= 1) return 409;
      await tx.bandMember.delete({ where: { id: member.id } });
      return 200;
    });
    if (result !== 200) return NextResponse.json({ error: result === 409 ? "Make another member an admin before leaving." : "You are no longer a member." }, { status: result });
    (await cookies()).delete("activeBandId");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Leave band error", error);
    return NextResponse.json({ error: "Could not leave the band." }, { status: 500 });
  }
}
