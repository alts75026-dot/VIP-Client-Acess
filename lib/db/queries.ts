// =============================================================================
// Database Query Functions
// =============================================================================
// Reusable data access layer built on Prisma. All database interactions go
// through these functions — the Express routes never call Prisma directly.
// =============================================================================

import { prisma } from './prisma.js';
import type { Prisma } from '@prisma/client';
import { tradeLockerLogger } from '../tradelocker/logger.js';

// ---------------------------------------------------------------------------
// User Queries
// ---------------------------------------------------------------------------

/**
 * Find an existing user by email, or create a new one if not found.
 * This is the primary entry point during webhook processing.
 */
export async function findOrCreateUser(data: {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  password?: string;
}) {
  const normalizedEmail = data.email.toLowerCase().trim();

  try {
    // Try to find existing user first
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      tradeLockerLogger.info('Found existing user', { userId: existing.id, email: normalizedEmail });
      return existing;
    }

    // Create new user
    const newUser = await prisma.user.create({
      data: {
        email: normalizedEmail,
        firstName: data.firstName || null,
        lastName: data.lastName || null,
        phone: data.phone || null,
        password: data.password || null,
      },
    });

    tradeLockerLogger.info('Created new user', { userId: newUser.id, email: normalizedEmail });
    return newUser;
  } catch (error) {
    tradeLockerLogger.error('Failed to find or create user', error, { email: normalizedEmail });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Challenge Queries
// ---------------------------------------------------------------------------

/**
 * Create a new challenge record in the database.
 */
export async function createChallenge(data: {
  userId: string;
  market: string;
  steps: string;
  accountType: string;
  capitalSize: string;
  price: number;
  status?: string;
}) {
  try {
    const challenge = await prisma.challenge.create({
      data: {
        userId: data.userId,
        market: data.market,
        steps: data.steps,
        accountType: data.accountType,
        capitalSize: data.capitalSize,
        price: new Prisma.Decimal(data.price),
        status: data.status || 'pending',
      },
    });

    tradeLockerLogger.info('Created challenge', {
      challengeId: challenge.id,
      userId: data.userId,
      capitalSize: data.capitalSize,
    });

    return challenge;
  } catch (error) {
    tradeLockerLogger.error('Failed to create challenge', error, { userId: data.userId });
    throw error;
  }
}

/**
 * Update the status of a challenge.
 */
export async function updateChallengeStatus(challengeId: string, status: string) {
  try {
    const updated = await prisma.challenge.update({
      where: { id: challengeId },
      data: { status },
    });

    tradeLockerLogger.info('Updated challenge status', { challengeId, status });
    return updated;
  } catch (error) {
    tradeLockerLogger.error('Failed to update challenge status', error, { challengeId, status });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Order Queries
// ---------------------------------------------------------------------------

/**
 * Create an order record linked to a challenge and user.
 */
export async function createOrder(data: {
  challengeId: string;
  userId: string;
  stripePaymentId: string;
  stripeCustomerId?: string;
  amount: number;
  currency?: string;
  status?: string;
  stripeEventId?: string;
}) {
  try {
    const order = await prisma.order.create({
      data: {
        challengeId: data.challengeId,
        userId: data.userId,
        stripePaymentId: data.stripePaymentId,
        stripeCustomerId: data.stripeCustomerId || null,
        amount: new Prisma.Decimal(data.amount),
        currency: data.currency || 'usd',
        status: data.status || 'succeeded',
        stripeEventId: data.stripeEventId || null,
      },
    });

    tradeLockerLogger.info('Created order', {
      orderId: order.id,
      challengeId: data.challengeId,
      stripePaymentId: data.stripePaymentId,
    });

    return order;
  } catch (error) {
    tradeLockerLogger.error('Failed to create order', error, {
      challengeId: data.challengeId,
      stripePaymentId: data.stripePaymentId,
    });
    throw error;
  }
}

/**
 * Check if an order with this Stripe event ID already exists (idempotency).
 */
export async function findOrderByStripeEventId(stripeEventId: string) {
  return prisma.order.findFirst({
    where: { stripeEventId },
  });
}

/**
 * Check if an order with this Stripe payment ID already exists.
 */
export async function findOrderByStripePaymentId(stripePaymentId: string) {
  return prisma.order.findUnique({
    where: { stripePaymentId },
  });
}

// ---------------------------------------------------------------------------
// TradeLocker Account Queries
// ---------------------------------------------------------------------------

/**
 * Save a newly provisioned TradeLocker account to the database.
 */
export async function createTradeLockerAccount(data: {
  challengeId: string;
  userId: string;
  tradeLockerUserId: string;
  accountId: string;
  login: string;
  password?: string;
  server: string;
  accountType: string;
  challengeSize: string;
  status?: string;
}) {
  try {
    const account = await prisma.tradeLockerAccount.create({
      data: {
        challengeId: data.challengeId,
        userId: data.userId,
        tradeLockerUserId: data.tradeLockerUserId,
        accountId: data.accountId,
        login: data.login,
        password: data.password || null,
        server: data.server,
        accountType: data.accountType,
        challengeSize: data.challengeSize,
        platform: 'TradeLocker',
        status: data.status || 'active',
      },
    });

    tradeLockerLogger.info('Saved TradeLocker account to DB', {
      id: account.id,
      accountId: data.accountId,
      login: data.login,
      challengeId: data.challengeId,
    });

    return account;
  } catch (error) {
    tradeLockerLogger.error('Failed to save TradeLocker account', error, {
      challengeId: data.challengeId,
      accountId: data.accountId,
    });
    throw error;
  }
}

/**
 * Get all TradeLocker accounts for a given user email.
 * Returns accounts with challenge details for dashboard display.
 */
export async function getTradeLockerAccountsByEmail(email: string) {
  const normalizedEmail = email.toLowerCase().trim();

  try {
    const accounts = await prisma.tradeLockerAccount.findMany({
      where: {
        user: {
          email: normalizedEmail,
        },
      },
      include: {
        challenge: {
          select: {
            market: true,
            steps: true,
            capitalSize: true,
            status: true,
            createdAt: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return accounts;
  } catch (error) {
    tradeLockerLogger.error('Failed to fetch TradeLocker accounts', error, { email: normalizedEmail });
    throw error;
  }
}

/**
 * Get a single TradeLocker account by its database ID.
 */
export async function getTradeLockerAccountById(id: string) {
  return prisma.tradeLockerAccount.findUnique({
    where: { id },
    include: {
      challenge: true,
      user: {
        select: {
          email: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  });
}

/**
 * Update the status of a TradeLocker account.
 */
export async function updateTradeLockerAccountStatus(id: string, status: string) {
  try {
    const updated = await prisma.tradeLockerAccount.update({
      where: { id },
      data: { status },
    });

    tradeLockerLogger.info('Updated TradeLocker account status', { id, status });
    return updated;
  } catch (error) {
    tradeLockerLogger.error('Failed to update TradeLocker account status', error, { id, status });
    throw error;
  }
}
