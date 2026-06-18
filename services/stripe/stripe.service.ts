// =============================================================================
// Stripe Payment Service
// =============================================================================
// Handles Stripe Checkout Session creation and webhook signature verification.
// Used by the Express routes to process challenge purchases.
// =============================================================================

import Stripe from 'stripe';
import dotenv from 'dotenv';
import { tradeLockerLogger } from '../../lib/tradelocker/logger.js';
import { CHALLENGE_PRICING } from '../../lib/tradelocker/types.js';
import type { ChallengeCheckoutMetadata } from '../../lib/tradelocker/types.js';

dotenv.config();

// ---------------------------------------------------------------------------
// Stripe Client
// ---------------------------------------------------------------------------

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

if (!stripeSecretKey) {
  tradeLockerLogger.warn(
    'STRIPE_SECRET_KEY is not configured. Stripe payments will not work.'
  );
}

/** Stripe client instance. */
export const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, { apiVersion: '2025-05-28' })
  : null;

// ---------------------------------------------------------------------------
// Checkout Session
// ---------------------------------------------------------------------------

/**
 * Create a Stripe Checkout Session for a challenge purchase.
 *
 * @param metadata - Challenge configuration and user details
 * @param successUrl - URL to redirect after successful payment
 * @param cancelUrl  - URL to redirect if user cancels
 * @returns Stripe Checkout Session URL
 */
export async function createCheckoutSession(
  metadata: ChallengeCheckoutMetadata,
  successUrl: string,
  cancelUrl: string
): Promise<{ sessionId: string; url: string }> {
  if (!stripe) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env');
  }

  // Look up the price for this capital size
  const pricing = CHALLENGE_PRICING.find(
    (p) => p.capitalSize === metadata.capitalSize
  );

  if (!pricing) {
    throw new Error(`Invalid capital size: ${metadata.capitalSize}`);
  }

  tradeLockerLogger.info('Creating Stripe Checkout Session...', {
    email: metadata.email,
    capitalSize: metadata.capitalSize,
    priceUsd: pricing.priceUsd,
  });

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    customer_email: metadata.email,
    line_items: [
      {
        price_data: {
          currency: 'usd',
          product_data: {
            name: `Trading Challenge - ${metadata.capitalSize}`,
            description: `${metadata.market} ${metadata.steps} ${metadata.accountType} Challenge`,
            metadata: {
              market: metadata.market,
              steps: metadata.steps,
              accountType: metadata.accountType,
            },
          },
          unit_amount: pricing.priceUsd * 100, // Stripe uses cents
        },
        quantity: 1,
      },
    ],
    metadata: {
      // Store all challenge metadata on the session so the webhook can access it
      userId: metadata.userId,
      email: metadata.email,
      firstName: metadata.firstName,
      lastName: metadata.lastName,
      phone: metadata.phone || '',
      market: metadata.market,
      steps: metadata.steps,
      accountType: metadata.accountType,
      capitalSize: metadata.capitalSize,
      challengeId: metadata.challengeId,
    },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  tradeLockerLogger.info('Checkout Session created', {
    sessionId: session.id,
    url: session.url,
  });

  return {
    sessionId: session.id,
    url: session.url || '',
  };
}

// ---------------------------------------------------------------------------
// Webhook Verification
// ---------------------------------------------------------------------------

/**
 * Verify a Stripe webhook signature and parse the event.
 *
 * @param rawBody  - The raw request body (Buffer, NOT parsed JSON)
 * @param signature - The `stripe-signature` header value
 * @returns Verified Stripe Event object
 * @throws If signature verification fails
 */
export function verifyWebhookSignature(
  rawBody: Buffer,
  signature: string
): Stripe.Event {
  if (!stripe) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env');
  }

  if (!stripeWebhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not configured in .env');
  }

  try {
    const event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      stripeWebhookSecret
    );

    tradeLockerLogger.info('Webhook signature verified', {
      eventId: event.id,
      eventType: event.type,
    });

    return event;
  } catch (error) {
    tradeLockerLogger.error('Webhook signature verification failed', error);
    throw error;
  }
}

/**
 * Extract challenge metadata from a Stripe Checkout Session.
 */
export function extractChallengeMetadata(
  session: Stripe.Checkout.Session
): ChallengeCheckoutMetadata {
  const meta = session.metadata || {};

  return {
    userId: meta.userId || '',
    email: meta.email || (session.customer_email as string) || '',
    firstName: meta.firstName || '',
    lastName: meta.lastName || '',
    phone: meta.phone || undefined,
    market: meta.market || 'Forex',
    steps: meta.steps || '2 Step',
    accountType: meta.accountType || 'Standard',
    capitalSize: meta.capitalSize || '$25,000',
    challengeId: meta.challengeId || '',
  };
}

export default stripe;
