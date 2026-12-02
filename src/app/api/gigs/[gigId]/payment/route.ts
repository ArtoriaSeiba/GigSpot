import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { lockBandGig } from "@/lib/band-gig";
import { notifyBandMembers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

function paymentWhere(gigId: string, bandId: string): Prisma.FinanceTransactionWhereInput {
  return {
    bandId,
    OR: [{ gigPaymentId: gigId }, { gigPaymentId: null, description: { startsWith: "[GIG_PAYMENT:" + gigId + "]" } }],
  };
}

type Context = { params: Promise<{ gigId: string }> };

export async function GET(_req: Request, { params }: Context) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id);
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { gigId } = await params;
  const payment = await prisma.financeTransaction.findFirst({
    where: paymentWhere(gigId, member.bandId),
    select: { id: true },
  });
  return NextResponse.json({ isPaid: Boolean(payment) });
}

export async function POST(_req: Request, { params }: Context) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId, true);
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { gigId } = await params;
  const bandId = member.bandId;
  try {
    const result = await prisma.$transaction(async (tx) => {
      if (!await lockBandGig(tx, gigId, bandId)) return null;
      const existing = await tx.financeTransaction.findFirst({ where: paymentWhere(gigId, bandId) });
      if (existing) return { transaction: existing };

      const gig = await tx.gig.findUniqueOrThrow({ where: { id: gigId, bandId }, select: { title: true, income: true } });
      if (gig.income === null || !Number.isFinite(gig.income) || gig.income <= 0) return { error: "Set a positive income before recording payment." };

      const prefix = "[GIG_PAYMENT:" + gigId + "] Payment received for gig: ";
      const transaction = await tx.financeTransaction.create({
        data: { bandId, gigPaymentId: gigId, type: "INCOME", amount: gig.income, description: (prefix + gig.title).slice(0, 191) },
      });
      return { transaction, title: gig.title };
    });
    if (!result) return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    if (!result.transaction) return NextResponse.json({ error: result.error }, { status: 400 });
    if (result.title) {
      await notifyBandMembers({
        bandId, excludeUserId: userId, title: "Gig Payout Logged",
        message: "$" + result.transaction.amount + " income recorded for " + result.title + ".",
      });
    }

    return NextResponse.json({ success: true, transaction: result.transaction });
  } catch (error) {
    console.error("Failed to record gig payment", error);
    return NextResponse.json({ error: "Failed to record payment" }, { status: 500 });
  }
}
