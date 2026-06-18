// =============================================================================
// Prisma Client Singleton
// =============================================================================
// Prevents multiple Prisma Client instances during hot-reload in development.
// In production, a single instance is always reused.
// =============================================================================

import { PrismaClient } from '@prisma/client';

// Declare global type augmentation so we can cache the client on `globalThis`
declare global {
  // eslint-disable-next-line no-var
  var __prismaClient: PrismaClient | undefined;
}

/**
 * Create or reuse a PrismaClient singleton.
 * In development, we store the client on `globalThis` to survive HMR restarts
 * without exhausting database connections.
 */
function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  });

  return client;
}

// In production, always create a new client.
// In development, reuse the global instance to prevent connection leaks.
export const prisma: PrismaClient =
  globalThis.__prismaClient ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__prismaClient = prisma;
}

export default prisma;
