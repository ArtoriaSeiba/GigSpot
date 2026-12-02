import type { NextAuthOptions } from "next-auth";
import type { Adapter, AdapterAccount } from "next-auth/adapters";
import type { Prisma } from "@prisma/client";
import { decode } from "next-auth/jwt";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider, { type GoogleProfile } from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { compare } from "bcrypt";
import { prisma } from "@/lib/prisma";
import { googleCredentials } from "@/lib/auth-config";
import { safeAuthCallback } from "@/lib/auth-callback";
import { normalizeEmail } from "@/lib/password-reset";
import { decodeSession } from "@/lib/session-token";

const adapter = PrismaAdapter(prisma);
const google = googleCredentials();

async function verifyGoogleEmail(
  tx: Prisma.TransactionClient,
  user: { id: string; emailVerified: Date | null; password: string | null },
) {
  if (user.emailVerified) return;
  const now = new Date();
  // A verified Google identity proves ownership of the mailbox. A password
  // chosen before that proof must never gain access to the recovered account.
  await tx.user.updateMany({
    where: { id: user.id, emailVerified: null },
    data: {
      emailVerified: now,
      ...(user.password !== null ? { password: null, passwordChangedAt: now } : {}),
    },
  });
}

export const authOptions: NextAuthOptions = {
  adapter: {
    ...adapter,
    async linkAccount(account: AdapterAccount) {
      if (account.provider !== "google") return adapter.linkAccount!(account);
      // openid-client has validated this ID token. Bind its subject and verified
      // mailbox to the target row because v4 can also link to an active session.
      const payload = account.id_token?.split(".")[1];
      const claims = payload ? JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as GoogleProfile : null;
      const email = normalizeEmail(claims?.email);
      if (!email || claims?.email_verified !== true || claims.sub !== account.providerAccountId) {
        throw new Error("Google account linking requires a verified Google identity.");
      }

      return prisma.$transaction(async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: account.userId },
          select: { id: true, email: true, emailVerified: true, password: true },
        });
        if (!target || normalizeEmail(target.email) !== email) {
          throw new Error("Google account linking requires matching email addresses.");
        }
        await verifyGoogleEmail(tx, target);

        return tx.account.create({
          data: {
            userId: target.id,
            type: account.type,
            provider: account.provider,
            providerAccountId: account.providerAccountId,
            access_token: account.access_token,
            expires_at: account.expires_at,
            refresh_token: account.refresh_token,
            token_type: account.token_type,
            scope: account.scope,
            id_token: account.id_token,
            session_state: typeof account.session_state === "string" ? account.session_state : undefined,
            refresh_token_expires_in: typeof account.refresh_token_expires_in === "number" ? account.refresh_token_expires_in : undefined,
          },
        });
      });
    },
  } as Adapter,
  session: { strategy: "jwt" },
  // The OAuth state and PKCE cookies are salted, short-lived tokens without a user.
  jwt: { decode: (options) => options.salt ? decode(options) : decodeSession(options) },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    ...(google ? [GoogleProvider({
      ...google,
      allowDangerousEmailAccountLinking: true,
      authorization: { params: { scope: "openid email profile" } },
      profile(profile: GoogleProfile) {
        return { id: profile.sub, email: normalizeEmail(profile.email), name: profile.name, image: profile.picture, role: "MUSICIAN" };
      },
    })] : []),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        const password = credentials?.password;
        if (!email || typeof password !== "string" || !password || Buffer.byteLength(password) > 4096) return null;

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true, name: true, email: true, role: true, password: true, passwordChangedAt: true, emailVerified: true,
            accounts: { where: { provider: "google" }, select: { id: true }, take: 1 },
          },
        });
        if (!user?.password || (!user.emailVerified && user.accounts.length) || !await compare(password, user.password)) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          passwordChangedAt: user.passwordChangedAt?.getTime() ?? null,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      const googleProfile = profile as GoogleProfile | undefined;
      const email = normalizeEmail(googleProfile?.email);
      if (!email || googleProfile?.email_verified !== true) return false;

      const linked = await prisma.account.findUnique({
        where: { provider_providerAccountId: { provider: "google", providerAccountId: account.providerAccountId } },
        select: { user: { select: { id: true, email: true, password: true, emailVerified: true } } },
      });
      if (linked) {
        if (normalizeEmail(linked.user.email) === email) {
          await verifyGoogleEmail(prisma, linked.user);
          return true;
        }
        return linked.user.password === null || Boolean(linked.user.emailVerified);
      }
      const existing = await prisma.user.findUnique({ where: { email }, select: { email: true } });
      return !existing || normalizeEmail(existing.email) === email;
    },
    async redirect({ url, baseUrl }) {
      const origin = new URL(baseUrl).origin;
      if (url === "/login" || url === origin + "/login") return origin + "/login";
      return new URL(safeAuthCallback(url, origin) ?? "/dashboard", origin).href;
    },
    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        if (account?.provider === "credentials" && user.passwordChangedAt !== undefined) {
          token.passwordChangedAt = user.passwordChangedAt;
        } else {
          const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordChangedAt: true } });
          token.passwordChangedAt = record.passwordChangedAt?.getTime() ?? null;
        }
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.role = typeof token.role === "string" ? token.role : "MUSICIAN";
      return session;
    },
  },
};
