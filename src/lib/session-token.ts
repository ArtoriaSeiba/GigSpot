import { decode, type JWTDecodeParams } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

export async function decodeSession(options: JWTDecodeParams) {
  const token = await decode(options);
  const id = token?.sub;
  if (!id) return null;

  const user = await prisma.user.findUnique({ where: { id }, select: { passwordChangedAt: true } });
  if (!user || (token.passwordChangedAt ?? null) !== (user.passwordChangedAt?.getTime() ?? null)) return null;
  return token;
}
