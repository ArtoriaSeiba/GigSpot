import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { readImage } from "@/lib/object-storage";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return new Response(null, { status: 401 });
  const { key } = await params;
  const [scope, owner, file] = key;
  if (key.length !== 3 || !/^[a-z0-9-]{1,64}$/i.test(owner) || !/^[a-f0-9-]{36}\.webp$/.test(file)) return new Response(null, { status: 404 });
  const allowed = scope === "user" ? owner === userId : scope === "band" && await prisma.bandMember.findUnique({
    where: { userId_bandId: { userId, bandId: owner } },
    select: { id: true },
  });
  if (!allowed) return new Response(null, { status: 404 });
  try {
    const object = await readImage(key.join("/"), AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]));
    return object.Body ? new Response(object.Body.transformToWebStream(), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }) : new Response(null, { status: 404 });
  } catch (error) {
    const missing = error instanceof Error && ["NoSuchKey", "NotFound"].includes(error.name);
    return new Response(null, { status: missing ? 404 : 503 });
  }
}
