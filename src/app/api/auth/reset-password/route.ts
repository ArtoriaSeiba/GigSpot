import { NextResponse } from "next/server";
import { hash } from "bcrypt";
import { prisma } from "@/lib/prisma";
import { passwordResetPrefix, resetTokenDigest, validNewPassword } from "@/lib/password-reset";

class InvalidResetToken extends Error {}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { token, password } = body ?? {};
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
  }
  if (!validNewPassword(password)) {
    return NextResponse.json({ error: "Use at least 8 characters and at most 72 UTF-8 bytes for your password." }, { status: 400 });
  }

  try {
    const digest = resetTokenDigest(token);
    const record = await prisma.verificationToken.findUnique({ where: { token: digest } });
    if (!record?.identifier.startsWith(passwordResetPrefix) || record.expires <= new Date()) throw new InvalidResetToken();
    const userId = record.identifier.slice(passwordResetPrefix.length);
    const hashedPassword = await hash(password, 12);

    await prisma.$transaction(async (tx) => {
      const now = new Date();
      // Claim the user row first, matching the lock order used when issuing a link.
      const user = await tx.user.updateMany({
        where: { id: userId, password: { not: null } },
        data: { password: hashedPassword, passwordChangedAt: now, emailVerified: now },
      });
      if (!user.count) throw new InvalidResetToken();
      const consumed = await tx.verificationToken.deleteMany({
        where: { token: digest, identifier: record.identifier, expires: { gt: new Date() } },
      });
      if (!consumed.count) throw new InvalidResetToken();
    });

    return NextResponse.json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    if (error instanceof InvalidResetToken) return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
    console.error("Password reset failed", error instanceof Error ? error.name : "Error");
    return NextResponse.json({ error: "Could not reset your password." }, { status: 500 });
  }
}
