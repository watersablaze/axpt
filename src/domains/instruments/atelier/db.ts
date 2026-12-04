import type { PrismaClient } from "@axpt/source-authority-join";
import { prisma } from "@/infrastructure/db/prisma";

// Use the generated schema types while sharing the canonical runtime client.
export const atelierPrisma = prisma as unknown as PrismaClient;
