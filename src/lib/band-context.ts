import { prisma } from "@/lib/prisma";
import { cookies } from "next/headers";


export async function getBandContext(userId: string, requireAdmin = false) {
  const cookieStore = await cookies();
  const activeBandId = cookieStore.get("activeBandId")?.value;

  const selected = activeBandId ? await prisma.bandMember.findUnique({
    where: { userId_bandId: { userId, bandId: activeBandId } },
    include: { band: true },
  }) : null;
  const membership = selected ?? await prisma.bandMember.findFirst({
    where: { userId },
    orderBy: { id: "asc" },
    include: { band: true },
  });
  return requireAdmin && membership?.bandRole !== "ADMIN" ? null : membership;
}
