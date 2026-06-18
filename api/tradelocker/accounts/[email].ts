// =============================================================================
// Vercel Serverless Function: GET /api/tradelocker/accounts/[email]
// =============================================================================
// Returns all TradeLocker accounts for a user by email.
// =============================================================================

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const { email } = req.query;
  const emailStr = Array.isArray(email) ? email[0] : email;

  if (!emailStr) {
    return res.status(400).json({ success: false, message: 'Email is required' });
  }

  try {
    const normalizedEmail = emailStr.toLowerCase().trim();

    const accounts = await prisma.tradeLockerAccount.findMany({
      where: {
        user: { email: normalizedEmail },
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
      orderBy: { createdAt: 'desc' },
    });

    const formatted = accounts.map((acc) => ({
      id: acc.id,
      challengeSize: acc.challengeSize,
      login: acc.login,
      server: acc.server,
      platform: acc.platform,
      accountType: acc.accountType,
      status: acc.status,
      createdAt: acc.createdAt.toISOString(),
      accountId: acc.accountId,
      challenge: acc.challenge
        ? {
            market: acc.challenge.market,
            steps: acc.challenge.steps,
            capitalSize: acc.challenge.capitalSize,
            status: acc.challenge.status,
          }
        : null,
    }));

    return res.status(200).json({ success: true, accounts: formatted });
  } catch (error: any) {
    console.error('[TradeLocker] Error fetching accounts:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch trading accounts',
    });
  }
}
