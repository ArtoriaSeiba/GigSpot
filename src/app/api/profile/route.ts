import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { discardImage, readUploadForm, saveImage, UploadError } from "@/lib/object-storage";


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { 
      name: true, 
      email: true, 
      availability: true, 
      image: true,
      coverImage: true,
      phone: true,
      bio: true,
      bandMembers: {
        select: { bandId: true, bandRole: true, band: { select: { name: true, description: true } } }
      }
    }
  });

  return NextResponse.json(user);
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let avatar: string | undefined, cover: string | undefined;

  try {
    const form = await readUploadForm(req);
    const fields = { name: 191, availability: 2000, phone: 50, bio: 4000 } as const;
    const data: Partial<Record<keyof typeof fields, string>> = {};
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      const value = form.get(key);
      if (typeof value !== "string" || value.length > fields[key] || (key === "name" && !value.trim())) {
        return NextResponse.json({ error: "Check the profile fields and try again." }, { status: 400 });
      }
      data[key] = value.trim();
    }
    avatar = await saveImage(form.get("avatarFile"), "user", userId, 512);
    cover = await saveImage(form.get("coverFile"), "user", userId, 1600);
    const image = avatar ?? (form.get("removeAvatar") === "true" ? null : undefined);
    const coverImage = cover ?? (form.get("removeCover") === "true" ? null : undefined);
    const { user, previous } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
      const previous = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { image: true, coverImage: true } });
      const user = await tx.user.update({
        where: { id: userId },
        data: { ...data, image, coverImage },
        select: { name: true, email: true, availability: true, phone: true, bio: true, image: true, coverImage: true },
      });
      return { user, previous };
    });
    await Promise.all([
      image !== undefined && discardImage(previous.image, "user", userId),
      coverImage !== undefined && discardImage(previous.coverImage, "user", userId),
    ]);
    return NextResponse.json({ success: true, user });
  } catch (error) {
    await Promise.all([discardImage(avatar, "user", userId), discardImage(cover, "user", userId)]);
    if (error instanceof UploadError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Profile update error", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 });
  }
}
