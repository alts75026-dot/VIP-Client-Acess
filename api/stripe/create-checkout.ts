// =============================================================================
// Vercel Serverless Function: POST /api/stripe/create-checkout
// =============================================================================
// Creates a Stripe Checkout Session for challenge purchase.
// =============================================================================

import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';
import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

const CHALLENGE_PRICING: Record<string, number> = {
  '$10,000': 99,
  '$25,000': 229,
  '$50,000': 349,
  '$100,000': 549,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecretKey) {
    return res.status(500).json({ success: false, message: 'Stripe is not configured.' });
  }

  const stripe = new Stripe(stripeSecretKey, { apiVersion: '2025-05-28' as any });
  const { email, firstName, lastName, phone, market, steps, accountType, capitalSize } = req.body;

  if (!email || !market || !steps || !accountType || !capitalSize) {
    return res.status(400).json({
      success: false,
      message: 'Missing required fields: email, market, steps, accountType, capitalSize',
    });
  }

  try {
    // Find or create user
    const normalizedEmail = email.toLowerCase().trim();
    let user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: normalizedEmail,
          firstName: firstName || null,
          lastName: lastName || null,
          phone: phone || null,
        },
      });
    }

    const price = CHALLENGE_PRICING[capitalSize] || 229;

    // Create challenge record in pending state
    const challenge = await prisma.challenge.create({
      data: {
        userId: user.id,
        market,
        steps,
        accountType,
        capitalSize,
        price: new Prisma.Decimal(price),
        status: 'pending',
      },
    });

    // Create Stripe Checkout Session
    const origin = req.headers.origin || req.headers.referer || 'https://your-domain.vercel.app';
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: normalizedEmail,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Trading Challenge - ${capitalSize}`,
              description: `${market} ${steps} ${accountType} Challenge`,
            },
            unit_amount: price * 100,
          },
          quantity: 1,
        },
      ],
      metadata: {
        userId: user.id,
        email: normalizedEmail,
        firstName: firstName || '',
        lastName: lastName || '',
        phone: phone || '',
        market,
        steps,
        accountType,
        capitalSize,
        challengeId: challenge.id,
      },
      success_url: `${origin}/?payment=success&challengeId=${challenge.id}`,
      cancel_url: `${origin}/?payment=cancelled`,
    });

    return res.status(200).json({
      success: true,
      sessionId: session.id,
      url: session.url || '',
      challengeId: challenge.id,
    });
  } catch (error: any) {
    console.error('[Checkout] Error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to create checkout session',
    });
  }
}
