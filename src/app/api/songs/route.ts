import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";


import { getBandContext } from "@/lib/band-context";
import { CHART_LIMIT, MAX_BPM, MIN_BPM, NOTES_LIMIT, chordSequence, parseSongKey } from "@/lib/song-rehearsal";
import { timingChartKey, validateSongTiming } from "@/lib/song-timing";

const textLimits = { artist: 191, key: 50, originalKey: 50, chartKey: 50, chordChart: CHART_LIMIT, rehearsalNotes: NOTES_LIMIT, tuning: 100, recordingAlbum: 191 } as const;

const numericFields = {
  tempo: [MIN_BPM, MAX_BPM, `Enter a whole-number tempo from ${MIN_BPM} to ${MAX_BPM} BPM.`],
  originalTempo: [MIN_BPM, MAX_BPM, `Enter a whole-number tempo from ${MIN_BPM} to ${MAX_BPM} BPM.`],
  capo: [0, 24, "Enter a capo fret from 0 to 24."],
  recordingYear: [1800, 9999, "Invalid recording release year."],
  recordingDuration: [1, 86400, "Invalid recording duration."],
} as const;

function songFields(body: Record<string, unknown>, savedTempo?: { tempo: number | null; originalTempo: number | null }) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 191) return { error: "Enter a song title of up to 191 characters." } as const;

  const data: { title: string } & Partial<Record<keyof typeof textLimits, string | null>> &
    Partial<Record<keyof typeof numericFields, number | null>> = { title };
  for (const field of Object.keys(textLimits) as (keyof typeof textLimits)[]) {
    const raw = body[field];
    if (raw === undefined) continue;
    if (raw !== null && (typeof raw !== "string" || raw.length > textLimits[field])) {
      return { error: "One of the song fields is too long or invalid." } as const;
    }
    const value = raw?.trim() || null;
    data[field] = /Key$/.test(field) || field === "key" ? parseSongKey(value)?.name ?? value : value;
  }
  for (const field of Object.keys(numericFields) as (keyof typeof numericFields)[]) {
    const value = body[field];
    if (value === undefined) continue;
    if (value === null || value === "") {
      data[field] = null;
      continue;
    }
    const number = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
    const [min, max, error] = numericFields[field];
    const unchangedTempo = (field === "tempo" || field === "originalTempo") && number === savedTempo?.[field];
    if (!Number.isInteger(number) || (!unchangedTempo && (number < min || number > max))) {
      return { error } as const;
    }
    data[field] = number;
  }
  return { data } as const;
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (!bandMember) return NextResponse.json({ error: "No band found" }, { status: 404 });

  const id = new URL(req.url).searchParams.get("id");
  const songs = await prisma.song.findMany({
    where: { bandId: bandMember.bandId, ...(id ? { id } : {}) },
    orderBy: { title: "asc" }
  });

  return NextResponse.json(songs);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  
  if (bandMember?.bandRole !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Only admins can add songs" }, { status: 403 });
  }
  
  const band = bandMember.band;
  
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid song." }, { status: 400 });
    const fields = songFields(body);
    if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });
    const newSong = await prisma.song.create({
      data: {
        ...fields.data,
        bandId: band.id
      }
    });

    return NextResponse.json(newSong, { status: 201 });
  } catch (error) {
    console.error("Song creation error", error);
    return NextResponse.json({ error: "Failed to create song" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (bandMember?.bandRole !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.id !== "string") return NextResponse.json({ error: "Invalid song." }, { status: 400 });
    const { id } = body;
    const where = { id, bandId: bandMember.bandId };
    const existingSong = await prisma.song.findUnique({ where, select: { tempo: true, originalTempo: true } });
    if (!existingSong) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const fields = songFields(body, existingSong);
    if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

    const updatedSong = await prisma.song.update({
      where,
      data: fields.data
    });

    return NextResponse.json(updatedSong);
  } catch (error) {
    console.error("Song update error", error);
    return NextResponse.json({ error: "Failed to update song" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id);
  if (member?.bandRole !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = await req.json().catch(() => null);
    if (typeof body?.id !== "string" || typeof body.chartKey !== "string") {
      return NextResponse.json({ error: "Invalid song timing." }, { status: 400 });
    }
    const where = { id: body.id, bandId: member.bandId };
    const song = await prisma.song.findFirst({ where, select: { chordChart: true } });
    if (!song) return NextResponse.json({ error: "Song not found." }, { status: 404 });
    const chart = chordSequence(song.chordChart ?? "");
    if (body.chartKey !== timingChartKey(chart)) {
      return NextResponse.json({ error: "The chord chart changed. Reload the song before editing its timing." }, { status: 409 });
    }
    const timing = body.timing === null ? null : validateSongTiming(chart, body.timing);
    if (!timing && body.timing !== null) return NextResponse.json({ error: "Check the chord durations and time signatures." }, { status: 400 });
    const practiceTiming = timing ? { ...timing, chartKey: body.chartKey as string } : null;
    const { count } = await prisma.song.updateMany({
      where: { ...where, chordChart: song.chordChart },
      data: { practiceTiming: practiceTiming ?? Prisma.DbNull },
    });
    if (!count) return NextResponse.json({ error: "The song changed. Reload the song before editing its timing." }, { status: 409 });
    return NextResponse.json({ practiceTiming });
  } catch (error) {
    console.error("Song timing update error", error);
    return NextResponse.json({ error: "Could not save song timing." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (bandMember?.bandRole !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const { id } = await req.json();

    const existingSong = await prisma.song.findUnique({ where: { id } });
    if (!existingSong || existingSong.bandId !== bandMember.bandId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await prisma.song.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Song delete error", error);
    return NextResponse.json({ error: "Failed to delete song" }, { status: 500 });
  }
}
