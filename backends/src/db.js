import { PrismaClient } from '@prisma/client';

// One Prisma client per Node process: shared by routes, workers and seed scripts.
export const prisma = new PrismaClient();
