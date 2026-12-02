import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBandContext } from "@/lib/band-context";
import { readGigPayment } from "@/lib/gig-payment-description";

function validAmount(value: unknown) {
  const amount = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(amount) && amount > 0 && amount <= 100_000_000 ? Math.round(amount * 100) / 100 || null : null;
}


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (!bandMember) return NextResponse.json({ error: "No band found" }, { status: 404 });

  const transactions = await prisma.financeTransaction.findMany({
    where: { bandId: bandMember.bandId },
    orderBy: { date: "desc" },
  });

  return NextResponse.json(transactions);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id, true);

  if (!bandMember) {
    return NextResponse.json({ error: "Forbidden: Only admins can add financial records" }, { status: 403 });
  }

  try {
    const { type, amount, description, date } = await req.json();
    const value = validAmount(amount);
    const recordedAt = date ? new Date(date) : new Date();
    if (!value || !["INCOME", "EXPENSE"].includes(type) || !Number.isFinite(recordedAt.getTime())) {
      return NextResponse.json({ error: "Enter a valid amount, type, and date." }, { status: 400 });
    }
    if (typeof description !== "string" || !description.trim() || readGigPayment(description.trim())) {
      return NextResponse.json({ error: "Enter a transaction description without a gig payment reference." }, { status: 400 });
    }

    const transaction = await prisma.financeTransaction.create({
      data: {
        type,
        amount: value,
        description,
        date: recordedAt,
        bandId: bandMember.bandId,
      },
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error("Finance error", error);
    return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id, true);
  if (!bandMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const { id, type, amount, description } = await req.json();

    const existingTx = await prisma.financeTransaction.findUnique({ where: { id } });
    if (!existingTx || existingTx.bandId !== bandMember.bandId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const payment = readGigPayment(existingTx.description);
    const value = validAmount(amount);
    if (!value || (!payment && !["INCOME", "EXPENSE"].includes(type))) {
      return NextResponse.json({ error: "Enter a valid amount and transaction type." }, { status: 400 });
    }
    if (typeof description !== "string" || !description.trim()) {
      return NextResponse.json({ error: "Enter a transaction description." }, { status: 400 });
    }
    const descriptionText = description.trim();
    const suppliedPayment = readGigPayment(descriptionText);
    if (suppliedPayment && suppliedPayment.gigId !== payment?.gigId) {
      return NextResponse.json({ error: "The gig payment reference cannot be changed." }, { status: 400 });
    }

    const updatedTx = await prisma.financeTransaction.update({
      where: { id },
      data: {
        type: payment ? "INCOME" : type,
        amount: value,
        description: payment ? `[GIG_PAYMENT:${payment.gigId}] ${suppliedPayment?.description ?? descriptionText}` : descriptionText,
      }
    });

    return NextResponse.json(updatedTx);
  } catch (error) {
    console.error("Finance update error", error);
    return NextResponse.json({ error: "Failed to update transaction" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id, true);
  if (!bandMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const { id } = await req.json();

    const existingTx = await prisma.financeTransaction.findUnique({ where: { id } });
    if (!existingTx || existingTx.bandId !== bandMember.bandId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await prisma.financeTransaction.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Finance delete error", error);
    return NextResponse.json({ error: "Failed to delete transaction" }, { status: 500 });
  }
}
