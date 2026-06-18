// =============================================================================
// Vercel Serverless Function: POST /api/stripe/webhook
// =============================================================================
// Handles Stripe webhook events (checkout.session.completed).
// Verifies signature → creates DB records → provisions TradeLocker account.
//
// IMPORTANT: This function needs the raw body for Stripe signature verification.
// Vercel provides this via the config export below.
// =============================================================================

import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';
import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

// Tell Vercel NOT to parse the body — we need the raw buffer for Stripe
export const config = {
  api: {
    bodyParser: false,
  },
};

/** Read the raw request body as a Buffer. */
function getRawBody(req: VercelRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const CHALLENGE_PRICING: Record<string, number> = {
  '$10,000': 99,
  '$25,000': 229,
  '$50,000': 349,
  '$100,000': 549,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecretKey || !stripeWebhookSecret) {
    console.error('[Webhook] Missing Stripe config');
    return res.status(500).json({ error: 'Stripe not configured' });
  }

  const stripe = new Stripe(stripeSecretKey, { apiVersion: '2025-05-28' as any });

  // Step 1: Get raw body and verify signature
  const signature = req.headers['stripe-signature'] as string;
  if (!signature) {
    return res.status(400).json({ error: 'Missing stripe-signature header' });
  }

  let event: Stripe.Event;
  try {
    const rawBody = await getRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, signature, stripeWebhookSecret);
  } catch (err: any) {
    console.error('[Webhook] Signature verification failed:', err.message);
    return res.status(400).json({ error: `Webhook signature failed: ${err.message}` });
  }

  // Step 2: Only handle checkout.session.completed
  if (event.type !== 'checkout.session.completed') {
    console.log(`[Webhook] Ignoring event: ${event.type}`);
    return res.status(200).json({ received: true, ignored: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const meta = session.metadata || {};

  // Step 3: Idempotency — check if already processed
  try {
    const existing = await prisma.order.findFirst({ where: { stripeEventId: event.id } });
    if (existing) {
      console.log(`[Webhook] Event ${event.id} already processed. Skipping.`);
      return res.status(200).json({ received: true, duplicate: true });
    }
  } catch (err) {
    console.warn('[Webhook] Idempotency check failed (non-critical)');
  }

  const email = (meta.email || session.customer_email || '').toLowerCase().trim();
  console.log('[Webhook] Processing checkout.session.completed:', {
    email,
    capitalSize: meta.capitalSize,
    market: meta.market,
  });

  try {
    // Step 4: Find or create user
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          firstName: meta.firstName || null,
          lastName: meta.lastName || null,
          phone: meta.phone || null,
        },
      });
    }

    // Step 5: Create or find the challenge
    const price = CHALLENGE_PRICING[meta.capitalSize] || 229;
    let challenge;

    if (meta.challengeId) {
      challenge = await prisma.challenge.findUnique({ where: { id: meta.challengeId } });
    }

    if (!challenge) {
      challenge = await prisma.challenge.create({
        data: {
          userId: user.id,
          market: meta.market || 'Forex',
          steps: meta.steps || '2 Step',
          accountType: meta.accountType || 'Standard',
          capitalSize: meta.capitalSize || '$25,000',
          price: new Prisma.Decimal(price),
          status: 'active',
        },
      });
    } else {
      // Update to active
      await prisma.challenge.update({
        where: { id: challenge.id },
        data: { status: 'active' },
      });
    }

    // Step 6: Create order record
    await prisma.order.create({
      data: {
        challengeId: challenge.id,
        userId: user.id,
        stripePaymentId: session.id,
        stripeCustomerId: (session.customer as string) || null,
        amount: new Prisma.Decimal(price),
        currency: 'usd',
        status: 'succeeded',
        stripeEventId: event.id,
      },
    });

    // Step 7: Provision TradeLocker account
    let tlResult = null;
    const tlApiBaseUrl = process.env.TRADELOCKER_API_BASE_URL;
    const tlApiKey = process.env.TRADELOCKER_API_KEY;

    if (tlApiBaseUrl && tlApiKey) {
      try {
        // Authenticate with TradeLocker
        const authRes = await fetch(`${tlApiBaseUrl}/auth/jwt/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': tlApiKey },
          body: JSON.stringify({
            apiKey: tlApiKey,
            brandId: process.env.TRADELOCKER_BRAND_ID || '',
          }),
        });
        const authData = await authRes.json();
        const accessToken = authData.accessToken;

        if (accessToken) {
          // Create user on TradeLocker
          const password = `TL-${Math.random().toString(36).slice(2, 8)}${Math.floor(1000 + Math.random() * 9000)}`;
          let tlUserId = '';

          try {
            const userRes = await fetch(`${tlApiBaseUrl}/users`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': tlApiKey,
                'Authorization': `Bearer ${accessToken}`,
              },
              body: JSON.stringify({
                email,
                firstName: meta.firstName || '',
                lastName: meta.lastName || '',
                password,
              }),
            });
            const userData = await userRes.json();
            tlUserId = userData.userId || '';
          } catch (e: any) {
            console.warn('[Webhook] TL user creation failed:', e.message);
          }

          if (tlUserId) {
            // Create trading account
            const balanceMap: Record<string, number> = {
              '$10,000': 10000,
              '$25,000': 25000,
              '$50,000': 50000,
              '$100,000': 100000,
            };
            const initialBalance = balanceMap[meta.capitalSize] || 25000;

            const accRes = await fetch(`${tlApiBaseUrl}/accounts`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': tlApiKey,
                'Authorization': `Bearer ${accessToken}`,
              },
              body: JSON.stringify({
                userId: tlUserId,
                server: process.env.TRADELOCKER_DEFAULT_SERVER || 'TradeLocker-Demo',
                accountType: (meta.accountType || 'standard').toLowerCase(),
                initialBalance,
                leverage: parseInt(process.env.TRADELOCKER_DEFAULT_LEVERAGE || '100'),
                currency: 'USD',
              }),
            });
            const accData = await accRes.json();

            tlResult = {
              tradeLockerUserId: tlUserId,
              accountId: accData.accountId || `TL-${Date.now()}`,
              login: accData.login || `${Math.floor(100000 + Math.random() * 900000)}`,
              password: accData.password || password,
              server: accData.server || process.env.TRADELOCKER_DEFAULT_SERVER || 'TradeLocker-Demo',
            };
          }
        }
      } catch (tlError: any) {
        console.error('[Webhook] TradeLocker provisioning failed:', tlError.message);
      }
    }

    // Step 8: Save TradeLocker account to DB
    if (tlResult) {
      await prisma.tradeLockerAccount.create({
        data: {
          challengeId: challenge.id,
          userId: user.id,
          tradeLockerUserId: tlResult.tradeLockerUserId,
          accountId: tlResult.accountId,
          login: tlResult.login,
          password: tlResult.password,
          server: tlResult.server,
          accountType: meta.accountType || 'Standard',
          challengeSize: meta.capitalSize || '$25,000',
          platform: 'TradeLocker',
          status: 'active',
        },
      });

      console.log('[Webhook] ✓ Challenge provisioned:', {
        challengeId: challenge.id,
        login: tlResult.login,
      });
    } else {
      // Mark as provisioning_failed if TL API not available
      await prisma.challenge.update({
        where: { id: challenge.id },
        data: { status: 'provisioning_failed' },
      });
      console.warn('[Webhook] ⚠ TradeLocker not configured or provisioning failed.');
    }

    return res.status(200).json({ received: true, success: true });
  } catch (err: any) {
    console.error('[Webhook] Error processing payment:', err);
    return res.status(200).json({ received: true, error: err.message });
  }
}
