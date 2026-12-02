import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { lockBandGig } from "@/lib/band-gig";
import { gigDateKey, parseGigLoadIn } from "@/lib/gig-calendar";
import { readGigPayment } from "@/lib/gig-payment-description";
import { forEachCalendarBatch, removeGoogleGigEvent } from "@/lib/google-gig-sync";
import { notifyBandMembers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const gigFields = z.object({
  title: z.string().trim().min(1).max(191),
  date: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+new Date(value))
    && new Date(value).toISOString().slice(0, 10) === value),
  venue: z.string().trim().min(1).max(191),
  loadInTime: z.string().nullish(),
  notes: z.string().max(16_000).nullish(),
  income: z.union([z.string().max(32), z.number()]).nullish(),
  gigId: z.string().min(1).max(191).optional(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id);
  if (!member) return NextResponse.json([]);
  const bandId = member.bandId;

  const [gigs, payments] = await Promise.all([
    prisma.gig.findMany({
      where: { bandId },
      orderBy: { date: "asc" },
      include: {
        setlists: {
          orderBy: { id: "asc" },
          select: {
            id: true, name: true,
            songs: {
              where: { song: { bandId } },
              orderBy: { order: "asc" },
              select: { id: true, song: { select: { title: true, key: true, tempo: true } } },
            },
          },
        },
      },
    }),
    prisma.financeTransaction.findMany({
      where: { bandId, OR: [{ gigPaymentId: { not: null } }, { description: { startsWith: "[GIG_PAYMENT:" } }] },
      select: { gigPaymentId: true, description: true },
    }),
  ]);

  const paid = new Set(payments.map((p) => p.gigPaymentId ?? readGigPayment(p.description)?.gigId));
  return NextResponse.json(gigs.map((gig) => ({ ...gig, isPaid: paid.has(gig.id) })));
}

async function saveGig(req: Request, edit: boolean) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId, true);
  if (!member) return NextResponse.json({ error: "Only band admins can save gigs." }, { status: 403 });

  const parsed = gigFields.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (edit && !parsed.data.gigId)) {
    return NextResponse.json({ error: "Check the gig title, date and venue." }, { status: 400 });
  }
  const { gigId, title, date, venue, notes } = parsed.data;
  const loadInTime = parsed.data.loadInTime ? parseGigLoadIn(parsed.data.loadInTime) : null;
  const income = parsed.data.income === "" || parsed.data.income == null ? null : Number(parsed.data.income);
  if ((loadInTime && !Number.isFinite(+loadInTime)) || (income !== null && (!Number.isFinite(income) || income < 0 || income > 100_000_000))) {
    return NextResponse.json({ error: "Enter a valid load-in time and expected income." }, { status: 400 });
  }

  const bandId = member.bandId;
  const data = { title, date: new Date(date), venue, notes, loadInTime, income };
  try {
    if (edit) {
      const gig = await prisma.gig.update({ where: { id: gigId, bandId }, data });
      return NextResponse.json(gig);
    }

    const gig = await prisma.gig.create({ data: { ...data, bandId } });
    await notifyBandMembers({
      bandId, excludeUserId: userId, title: "New Gig: " + gig.title,
      message: gig.venue + " on " + gigDateKey(gig.date) + ".",
    });
    return NextResponse.json(gig, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    }
    console.error("Gig save failed", error);
    return NextResponse.json({ error: "Could not save the gig." }, { status: 500 });
  }
}

export function POST(req: Request) {
  return saveGig(req, false);
}

export function PUT(req: Request) {
  return saveGig(req, true);
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id, true);
  if (!member) return NextResponse.json({ error: "Only band admins can delete gigs." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const gigId = body?.gigId;
  if (typeof gigId !== "string" || !gigId) return NextResponse.json({ error: "Gig ID is required" }, { status: 400 });

  try {
    const bandId = member.bandId;
    const syncs = await prisma.$transaction(async (tx) => {
      if (!await lockBandGig(tx, gigId, bandId)) return null;
      const { gigSyncs } = await tx.gig.findUniqueOrThrow({
        where: { id: gigId, bandId },
        select: { gigSyncs: { select: { userId: true, googleEventId: true } } },
      });
      await tx.gig.delete({ where: { id: gigId, bandId } });
      return gigSyncs;
    });
    if (!syncs) return NextResponse.json({ error: "Gig not found" }, { status: 404 });

    after(() => forEachCalendarBatch(syncs, async (sync) => {
      try {
        await removeGoogleGigEvent(sync.userId, sync.googleEventId);
      } catch (error) {
        console.error("Could not remove a deleted gig from Google Calendar", error);
      }
    }));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Gig deletion failed", error);
    return NextResponse.json({ error: "Could not delete the gig." }, { status: 500 });
  }
}
