import type { Prisma } from "@prisma/client";

export async function lockBandGig(tx: Prisma.TransactionClient, gigId: string, bandId: string) {
  const [gig] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM Gig WHERE id = ${gigId} AND bandId = ${bandId} FOR UPDATE`;
  return Boolean(gig);
}
