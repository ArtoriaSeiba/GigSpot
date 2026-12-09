import { compare } from "bcrypt";
import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { discardImage, readUploadForm, saveImage, UploadError } from "@/lib/object-storage";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId, true);
  if (!member) return NextResponse.json({ error: "Forbidden - Admins only" }, { status: 403 });
  const bandId = member.bandId;

  let logoUrl: string | undefined;
  let coverUrl: string | undefined;
  try {
    const form = await readUploadForm(req);
    const fields = { name: 191, description: 16_000, location: 191, genres: 191, instagram: 191, spotify: 191, youtube: 191, website: 191 } as const;
    const data: Partial<Record<keyof typeof fields, string>> = {};
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      const value = form.get(key);
      if (value === null && key !== "name") continue;
      if (typeof value !== "string" || value.length > fields[key] || (key === "name" && !value.trim())) {
        return NextResponse.json({ error: "Check the band profile fields and try again." }, { status: 400 });
      }
      data[key] = value.trim();
    }

    logoUrl = await saveImage(form.get("logoFile"), "band", bandId, 512);
    coverUrl = await saveImage(form.get("coverFile"), "band", bandId, 1600);
    const logo = logoUrl ?? (form.get("removeLogo") === "true" ? null : undefined);
    const cover = coverUrl ?? (form.get("removeCover") === "true" ? null : undefined);
    const { band, previous } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Band WHERE id = ${bandId} FOR UPDATE`;
      const previous = await tx.band.findUniqueOrThrow({ where: { id: bandId }, select: { logoUrl: true, coverUrl: true } });
      const band = await tx.band.update({
        where: { id: bandId, members: { some: { userId, bandRole: "ADMIN" } } },
        data: { ...data, logoUrl: logo, coverUrl: cover },
      });
      return { band, previous };
    });

    await Promise.all([
      logo !== undefined && discardImage(previous.logoUrl, "band", bandId),
      cover !== undefined && discardImage(previous.coverUrl, "band", bandId),
    ]);
    return NextResponse.json(band);
  } catch (error) {
    await Promise.all([discardImage(logoUrl, "band", bandId), discardImage(coverUrl, "band", bandId)]);
    if (error instanceof UploadError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Failed to update band profile", error);
    return NextResponse.json({ error: "Could not save the band profile." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId, true);
  if (!member) return NextResponse.json({ error: "Forbidden - Admins only" }, { status: 403 });
  const bandId = member.bandId;
  const body = await req.json().catch(() => null);

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { password: true, accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } },
    });
    if (body?.bandId && body.bandId !== bandId) return NextResponse.json({ error: "Switch back to the band you want to disband." }, { status: 409 });
    if (user?.password) {
      if (typeof body?.password !== "string" || !body.password) {
        return NextResponse.json({ error: "Enter your password to disband the band." }, { status: 400 });
      }
      if (!await compare(body.password, user.password)) return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
    } else if (!user?.accounts.length || body?.bandId !== bandId || body?.confirmation !== member.band.name) {
      return NextResponse.json({ error: "Type the current band name to confirm." }, { status: 400 });
    }

    const band = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Band WHERE id = ${bandId} FOR UPDATE`;
      const members = await tx.bandMember.findMany({
        where: { bandId, userId: { not: userId } },
        select: { userId: true },
      });
      const band = await tx.band.delete({
        where: {
          id: bandId, name: member.band.name,
          members: { some: { userId, bandRole: "ADMIN" } },
        },
        select: { name: true, logoUrl: true, coverUrl: true },
      });
      if (members.length) {
        await tx.notification.createMany({
          data: members.map(({ userId: recipient }) => ({
            userId: recipient,
            title: "Band Disbanded",
            message: 'The band "' + band.name + '" has been disbanded by an admin.',
          })),
        });
      }
      return band;
    });

    const jar = await cookies();
    jar.delete("activeBandId");
    after(async () => {
      await Promise.all([discardImage(band.logoUrl, "band", bandId), discardImage(band.coverUrl, "band", bandId)]);
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete band", error);
    return NextResponse.json({ error: "Could not disband the band." }, { status: 500 });
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId);
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const user = member.bandRole === "ADMIN" ? await prisma.user.findUnique({
    where: { id: userId }, select: { password: true },
  }) : null;

  const canLeave = member.bandRole !== "ADMIN" || await prisma.bandMember.count({ where: { bandId: member.bandId, bandRole: "ADMIN" } }) > 1;
  return NextResponse.json({ band: member.band, role: member.bandRole, requiresPassword: Boolean(user?.password), canLeave });
}

