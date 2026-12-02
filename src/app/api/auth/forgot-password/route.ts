import { randomBytes } from "node:crypto";
import { after, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { appOrigin } from "@/lib/auth-config";
import { safeAuthCallback } from "@/lib/auth-callback";
import { normalizeEmail, passwordResetCooldown, passwordResetLifetime, passwordResetPrefix, resetTokenDigest } from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";

async function sendReset(email: string, origin: string, callback: string | null) {
  const { BREVO_API_KEY, BREVO_SENDER_EMAIL, RESEND_API_KEY, EMAIL_FROM, EMAIL_USER, EMAIL_PASS } = process.env;
  const brevo = BREVO_API_KEY && BREVO_SENDER_EMAIL;
  if (!brevo && !(RESEND_API_KEY && EMAIL_FROM) && !(EMAIL_USER && EMAIL_PASS)) return;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, password: true, accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } },
  });
  if (!user?.email || (!user.password && !user.accounts.length)) return;

  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const identifier = passwordResetPrefix + user.id;
  const eligible = await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.id, OR: [
        { passwordResetRequestedAt: null },
        { passwordResetRequestedAt: { lte: new Date(+now - passwordResetCooldown) } },
      ] },
      data: { passwordResetRequestedAt: now },
    });
    if (!count) return false;

    if (user.password) {
      await tx.verificationToken.deleteMany({ where: { identifier } });
      await tx.verificationToken.create({
        data: { identifier, token: resetTokenDigest(token), expires: new Date(+now + passwordResetLifetime) },
      });
    }
    return true;
  });
  if (!eligible) return;

  const url = new URL(user.password ? "/reset-password" : "/login", origin);
  if (user.password) url.searchParams.set("token", token);
  if (callback) url.searchParams.set("callbackUrl", callback);

  const mail = {
    to: user.email,
    subject: user.password ? "Reset your GigSpot password" : "Sign in to your GigSpot account",
    text: user.password
      ? "Use this link to reset your GigSpot password. It expires in one hour.\n\n" + url.href
      : "This account signs in with Google. Choose Continue with Google on the sign-in page.\n\n" + url.href,
  };

  if (BREVO_API_KEY && BREVO_SENDER_EMAIL) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": BREVO_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "GigSpot Security", email: BREVO_SENDER_EMAIL },
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Brevo rejected the password reset email (" + response.status + ").");
  } else if (RESEND_API_KEY && EMAIL_FROM) {
    const { error } = await new Resend(RESEND_API_KEY).emails.send({ ...mail, from: EMAIL_FROM });
    if (error) throw new Error("Resend rejected the password reset email.");
  } else {
    const transport = nodemailer.createTransport({
      service: "gmail",
      auth: { user: EMAIL_USER, pass: EMAIL_PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    await transport.sendMail({ ...mail, from: EMAIL_FROM || ("GigSpot Security <" + EMAIL_USER + ">") });
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const origin = appOrigin();
  if (email && origin) {
    const callback = safeAuthCallback(typeof body?.callback === "string" ? body.callback : null, origin);
    after(async () => {
      try {
        await sendReset(email, origin, callback);
      } catch (error) {
        console.error("Password reset delivery failed", error instanceof Error ? error.name : "Error");
      }
    });
  }

  return NextResponse.json({ success: true, message: "If an account exists, a reset link has been sent." });
}
