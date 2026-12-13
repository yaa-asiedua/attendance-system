import { PrismaClient } from '@prisma/client';

/** The one shared connection to the database. */
export const prisma = new PrismaClient();
