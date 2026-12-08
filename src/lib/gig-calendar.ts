export const gigTimeZone = "Asia/Kuala_Lumpur";
const fourHours = 4 * 60 * 60 * 1000;
const gigDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: gigTimeZone, year: "numeric", month: "2-digit", day: "2-digit",
});
const loadInClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: gigTimeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

type CalendarGig = {
  id: string;
  date: Date | string;
  loadInTime: Date | string | null;
  title: string;
  venue: string;
  notes?: string | null;
};

export function gigDateKey(date: Date | string) {
  return gigDay.format(new Date(date));
}

const readableGigDate = new Intl.DateTimeFormat("en-GB", { timeZone: gigTimeZone, day: "numeric", month: "short", year: "numeric" });
const readableGigDateWithWeekday = new Intl.DateTimeFormat("en-GB", { timeZone: gigTimeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function formatGigDate(date: Date | string, withWeekday = false) {
  return (withWeekday ? readableGigDateWithWeekday : readableGigDate).format(new Date(date));
}

export function formatGigLoadIn(date: Date | string) {
  return loadInClock.format(new Date(date));
}

export function parseGigLoadIn(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value) ? value + "+08:00" : value);
}

function gigDescription(gig: CalendarGig) {
  const time = gig.loadInTime ? formatGigLoadIn(gig.loadInTime) + " (Malaysia time)" : "N/A";
  return "Load in: " + time + "\nNotes: " + (gig.notes || "None");
}

function gigCalendarTimes(gig: CalendarGig) {
  if (gig.loadInTime) {
    const start = new Date(gig.loadInTime);
    return { start, end: new Date(+start + fourHours), allDay: false };
  }
  const start = new Date(gigDateKey(gig.date));
  return { start, end: new Date(+start + 24 * 60 * 60 * 1000), allDay: true };
}

export function googleGigEvent(gig: CalendarGig) {
  const { start, end, allDay } = gigCalendarTimes(gig);
  const eventTime = (date: Date) => allDay
    ? { date: date.toISOString().slice(0, 10) }
    : { dateTime: date.toISOString(), timeZone: gigTimeZone };
  return {
    summary: gig.title,
    location: gig.venue,
    description: gigDescription(gig),
    start: eventTime(start),
    end: eventTime(end),
    extendedProperties: { private: { gigspotGigId: gig.id } },
  };
}

function icsText(text: string) {
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[;,]/g, "\\$&");
}

function foldIcs(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let folded = "";
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (bytes + length > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += char;
    bytes += length;
  }
  return folded;
}

export function gigIcs(gig: CalendarGig, now = new Date()) {
  const utc = (date: Date) => date.toISOString().replace(/-|:|\.\d+/g, "");
  const day = (date: Date) => utc(date).slice(0, 8);
  const { start, end, allDay } = gigCalendarTimes(gig);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GigSpot//Band Management//EN",
    "BEGIN:VEVENT",
    "UID:" + icsText(gig.id) + "@gigspot.app",
    "DTSTAMP:" + utc(now),
    allDay ? "DTSTART;VALUE=DATE:" + day(start) : "DTSTART:" + utc(start),
    allDay ? "DTEND;VALUE=DATE:" + day(end) : "DTEND:" + utc(end),
    "SUMMARY:" + icsText(gig.title),
    "LOCATION:" + icsText(gig.venue),
    "DESCRIPTION:" + icsText(gigDescription(gig)),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].map(foldIcs).join("\r\n");
}
