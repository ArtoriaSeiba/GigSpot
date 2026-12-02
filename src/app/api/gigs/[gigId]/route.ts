import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getBandContext } from "@/lib/band-context";
import { lockBandGig } from "@/lib/band-gig";


export async function GET(req: Request, { params }: { params: Promise<{ gigId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bandMember = await getBandContext(session.user.id);
  if (!bandMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const gigId = (await params).gigId;
  const query = new URL(req.url).searchParams;
  const reader = query.has("reader");
  const setlistId = reader ? query.get("setlistId") : null;

  const gig = await prisma.gig.findUnique({
    where: { id: gigId, bandId: bandMember.bandId },
    include: {
      setlists: {
        where: setlistId ? { id: setlistId } : undefined,
        orderBy: { id: "asc" },
        include: {
          songs: {
            where: { song: { bandId: bandMember.bandId } },
            include: { song: true },
            orderBy: { order: 'asc' }
          }
        }
      }
    }
  });

  if (!gig || gig.bandId !== bandMember.bandId) {
    return NextResponse.json({ error: "Gig not found" }, { status: 404 });
  }

  // Fetch all available songs for the band to allow adding to the setlist
  const availableSongs = reader ? [] : await prisma.song.findMany({
    where: { bandId: bandMember.bandId },
    orderBy: { title: 'asc' },
    select: { id: true, title: true, artist: true, key: true, tempo: true }
  });

  return NextResponse.json({ gig, availableSongs });
}

async function setlistMutation(
  req: Request,
  params: Promise<{ gigId: string }>,
  method: "POST" | "PUT" | "DELETE",
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id, true);
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { gigId } = await params;
  const body = await req.json().catch(() => null);
  const bandId = member.bandId;
  const ownedList = { gigId, gig: { bandId } };
  const ownedEntry = { setlist: ownedList, song: { bandId } };

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize order changes for the same gig, including the first setlist creation.
      if (!await lockBandGig(tx, gigId, bandId)) return NextResponse.json({ error: "Gig not found." }, { status: 404 });

      if (method === "DELETE") {
        if (typeof body?.setlistSongId !== "string") return NextResponse.json({ error: "Choose a song to remove." }, { status: 400 });
        const { count } = await tx.setlistSong.deleteMany({ where: { id: body.setlistSongId, ...ownedEntry } });
        return count ? NextResponse.json({ success: true }) : NextResponse.json({ error: "Setlist song not found." }, { status: 404 });
      }

      if (method === "POST") {
        if (typeof body?.songId !== "string") return NextResponse.json({ error: "Choose a song to add." }, { status: 400 });
        const song = await tx.song.findUnique({ where: { id: body.songId, bandId } });
        if (!song) return NextResponse.json({ error: "Song not found." }, { status: 404 });
        // The gig is locked and the song was checked against the active band.
        const { id: setlistId } = await tx.setlist.findFirst({
          where: ownedList, orderBy: { id: "asc" }, select: { id: true },
        }) ?? await tx.setlist.create({ data: { gigId, name: "Main Setlist" }, select: { id: true } });
        const last = await tx.setlistSong.findFirst({
          where: { setlistId, ...ownedEntry }, orderBy: { order: "desc" }, select: { order: true },
        });
        const entry = await tx.setlistSong.create({
          data: { setlistId, songId: song.id, order: (last?.order ?? 0) + 1 },
        });
        return NextResponse.json({ ...entry, song }, { status: 201 });
      }

      const rows: unknown = body?.reorderedSongs;
      if (!Array.isArray(rows) || !rows.length || rows.length > 1000
        || rows.some((row, index) => typeof row?.id !== "string" || row.order !== index + 1)
        || new Set(rows.map(({ id }) => id)).size !== rows.length) {
        return NextResponse.json({ error: "Send a complete, valid setlist order." }, { status: 400 });
      }
      const first = await tx.setlistSong.findFirst({ where: { id: rows[0].id, ...ownedEntry }, select: { setlistId: true } });
      if (!first) return NextResponse.json({ error: "Setlist not found." }, { status: 404 });
      const where = { setlistId: first.setlistId, ...ownedEntry };
      const entries = await tx.setlistSong.findMany({ where, select: { id: true } });
      const ids = new Set(entries.map(({ id }) => id));
      if (entries.length !== rows.length || rows.some(({ id }) => !ids.has(id))) {
        return NextResponse.json({ error: "The setlist changed. Refresh it and try again." }, { status: 409 });
      }
      const cases = rows.map(({ id, order }) => Prisma.sql`WHEN ${id} THEN ${order}`);
      await tx.$executeRaw`
        UPDATE SetlistSong AS entry
        JOIN Setlist AS list ON list.id = entry.setlistId
        JOIN Gig AS gig ON gig.id = list.gigId
        JOIN Song AS song ON song.id = entry.songId
        SET entry.${Prisma.raw("\x60order\x60")} = CASE entry.id ${Prisma.join(cases, " ")} END
        WHERE entry.setlistId = ${first.setlistId} AND gig.id = ${gigId}
          AND gig.bandId = ${bandId} AND song.bandId = ${bandId}
          AND entry.id IN (${Prisma.join([...ids])})
      `;
      return NextResponse.json({ success: true });
    }, { maxWait: 5_000, timeout: 10_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Song is already in the setlist." }, { status: 409 });
    }
    console.error("Setlist write failed", error);
    return NextResponse.json({ error: "Could not update the setlist." }, { status: 500 });
  }
}

type Context = { params: Promise<{ gigId: string }> };
export const POST = (req: Request, { params }: Context) => setlistMutation(req, params, "POST");
export const PUT = (req: Request, { params }: Context) => setlistMutation(req, params, "PUT");
export const DELETE = (req: Request, { params }: Context) => setlistMutation(req, params, "DELETE");
