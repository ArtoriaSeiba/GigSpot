import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hash } from "bcrypt";
import { prisma } from "@/lib/prisma";
import { normalizeEmail, validNewPassword } from "@/lib/password-reset";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  if (!name || name.length > 191 || !email || !validNewPassword(password)) {
    return NextResponse.json({ message: "Enter a valid name, email and password (8 characters minimum, 72 UTF-8 bytes maximum)." }, { status: 400 });
  }

  try {
    const user = await prisma.user.create({
      data: { name, email, password: await hash(password, 12) },
      select: { id: true },
    });
    return NextResponse.json({ message: "User registered successfully", userId: user.id }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ message: "User with this email already exists" }, { status: 409 });
    }
    console.error("Registration failed", error instanceof Error ? error.name : "Error");
    return NextResponse.json({ message: "Could not create your account." }, { status: 500 });
  }
}
