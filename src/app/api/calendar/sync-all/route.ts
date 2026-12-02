import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { gigDateKey } from "@/lib/gig-calendar";
import { openCalendar } from "@/lib/google-calendar";
import { CalendarConnectionError, calendarGigSelect, forEachCalendarBatch, syncGigToGoogle } from "@/lib/google-gig-sync";
import { prisma } from "@/lib/prisma";

export async function POST() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const member = await getBandContext(userId);
    if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const gigs = await prisma.gig.findMany({
      where: { bandId: member.bandId, date: { gte: new Date(gigDateKey(new Date())) } },
      select: calendarGigSelect(userId),
      orderBy: { date: "asc" },
    });
    if (!gigs.length) return NextResponse.json({ success: true, message: "No upcoming gigs to sync." });

    const calendar = await openCalendar(userId);
    if (!calendar.request) {
      return NextResponse.json({ error: "Connect Google Calendar to continue.", code: calendar.code }, { status: 409 });
    }

    const request = calendar.request;
    let synced = 0;
    let connectionError: CalendarConnectionError | undefined;
    const failures: string[] = [];
    await forEachCalendarBatch(gigs, async (gig) => {
      if (connectionError) return;
      try {
        await syncGigToGoogle(userId, gig, request);
        synced++;
      } catch (error) {
        failures.push(gig.title);
        if (error instanceof CalendarConnectionError) connectionError = error;
        else console.error("Google Calendar gig sync failed", error);
      }
    });

    if (connectionError) {
      return NextResponse.json({ error: connectionError.message, code: connectionError.code, synced }, { status: 409 });
    }
    if (failures.length && !synced) {
      return NextResponse.json({ error: "Could not sync upcoming gigs. Try again.", details: failures }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      message: failures.length
        ? "Synced " + synced + " gig(s). " + failures.length + " failed. Run sync again to retry."
        : "Synced " + synced + " gig(s) to your calendar.",
      failed: failures.length,
    });
  } catch (error) {
    console.error("Sync all gigs failed", error);
    return NextResponse.json({ error: "Could not sync gigs. Try again." }, { status: 500 });
  }
}
