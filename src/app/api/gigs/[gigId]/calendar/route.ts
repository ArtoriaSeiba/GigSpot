import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { openCalendar } from "@/lib/google-calendar";
import { CalendarConnectionError, calendarGigSelect, syncGigToGoogle } from "@/lib/google-gig-sync";
import { prisma } from "@/lib/prisma";

export async function POST(_request: Request, { params }: { params: Promise<{ gigId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const member = await getBandContext(userId);
    if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { gigId } = await params;
    const gig = await prisma.gig.findUnique({
      where: { id: gigId, bandId: member.bandId },
      select: calendarGigSelect(userId),
    });
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });

    const calendar = await openCalendar(userId);
    if (!calendar.request) throw new CalendarConnectionError(calendar.code);
    const eventUrl = await syncGigToGoogle(userId, gig, calendar.request);
    return NextResponse.json({ success: true, eventUrl });
  } catch (error) {
    if (error instanceof CalendarConnectionError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
    }
    console.error("Google Calendar sync failed", error);
    return NextResponse.json({ error: "Could not sync this gig. Try again." }, { status: 502 });
  }
}
