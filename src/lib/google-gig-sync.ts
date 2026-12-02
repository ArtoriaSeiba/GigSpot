import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { googleGigEvent } from "@/lib/gig-calendar";
import { openCalendar, type CalendarConnection } from "@/lib/google-calendar";
import { prisma } from "@/lib/prisma";
import { lockBandGig } from "@/lib/band-gig";

export function calendarGigSelect(userId: string) {
  return {
    id: true, bandId: true, title: true, venue: true, date: true, loadInTime: true, notes: true,
    gigSyncs: { where: { userId }, select: { googleEventId: true } },
  } satisfies Prisma.GigSelect;
}

export async function forEachCalendarBatch<T>(items: readonly T[], processItem: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (cursor < items.length) await processItem(items[cursor++]);
  }));
}

const eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const eventUrl = (id: string) => eventsUrl + "/" + encodeURIComponent(id);

type GoogleEvent = {
  id?: string;
  htmlLink?: string;
  status?: string;
  extendedProperties?: { private?: { gigspotGigId?: string } };
};

export class CalendarConnectionError extends Error {
  constructor(readonly code: "ACCOUNT_NOT_LINKED" | "CALENDAR_CONNECTION_REQUIRED" = "CALENDAR_CONNECTION_REQUIRED") {
    super("Connect Google Calendar to continue.");
  }
}

async function readEvent(response: Response) {
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error("Google Calendar returned " + response.status);
  const event: GoogleEvent = await response.json();
  return event.id && event.status !== "cancelled" ? event : null;
}

export async function syncGigToGoogle(
  userId: string,
  gig: Prisma.GigGetPayload<{ select: ReturnType<typeof calendarGigSelect> }>,
  calendar: CalendarConnection,
) {
  const payload = googleGigEvent(gig);
  const current = gig.gigSyncs[0]?.googleEventId;
  const patchTime = (time: typeof payload.start) => time.date
    ? { date: time.date, dateTime: null, timeZone: null }
    : { date: null, dateTime: time.dateTime, timeZone: time.timeZone };
  const update = { ...payload, start: patchTime(payload.start), end: patchTime(payload.end), status: "confirmed" };
  const request = async (url: string, method: "GET" | "POST" | "PATCH", body?: object) => {
    const result = await calendar(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    if (!result.response) throw new CalendarConnectionError(result.code);
    return result.response;
  };

  let event = current ? await readEvent(await request(eventUrl(current), "PATCH", update)) : null;
  let previous = current ?? "";
  for (let attempt = 0; !event?.id && attempt < 3; attempt++) {
    // Google accepts hexadecimal IDs. Use the same candidate across concurrent requests and retries.
    const id = createHash("sha256").update(JSON.stringify([userId, gig.id, previous])).digest("hex");
    const inserted = await request(eventsUrl, "POST", { ...payload, id });
    if (inserted.status === 409) {
      const existing = await readEvent(await request(eventUrl(id), "GET"));
      if (existing?.extendedProperties?.private?.gigspotGigId === gig.id) {
        event = await readEvent(await request(eventUrl(id), "PATCH", update));
      } else if (!existing && attempt < 2) {
        // A concurrent insert may become visible after this conflict. Retry its ID once.
        const retry = await readEvent(await request(eventUrl(id), "GET"));
        if (retry?.extendedProperties?.private?.gigspotGigId === gig.id) event = retry;
      }
    } else {
      event = await readEvent(inserted);
    }
    previous = id;
  }
  if (!event?.id) throw new Error("Google Calendar returned no usable event.");
  const googleEventId = event.id;

  const saved = await prisma.$transaction(async (tx) => {
    if (!await lockBandGig(tx, gig.id, gig.bandId)) return false;
    await tx.gigSync.upsert({
      where: { userId_gigId: { userId, gigId: gig.id } },
      create: { userId, gigId: gig.id, googleEventId },
      update: { googleEventId },
    });
    return true;
  });
  if (!saved) {
    await calendar(eventUrl(googleEventId), { method: "DELETE" });
    throw new Error("Gig was deleted during calendar sync.");
  }
  return event.htmlLink;
}

export async function removeGoogleGigEvent(userId: string, googleEventId: string) {
  const access = await openCalendar(userId);
  if (!access.request) return;
  const { response } = await access.request(eventUrl(googleEventId), { method: "DELETE" });
  if (response && !response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error("Google Calendar returned " + response.status);
  }
}
