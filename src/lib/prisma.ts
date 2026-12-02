import { PrismaClient } from "@prisma/client";

const store = globalThis as typeof globalThis & { gigspotPrisma?: PrismaClient };

export const prisma = store.gigspotPrisma ??= new PrismaClient();
