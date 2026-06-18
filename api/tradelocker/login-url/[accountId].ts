// =============================================================================
// Vercel Serverless Function: GET /api/tradelocker/login-url/[accountId]
// =============================================================================
// Returns the TradeLocker login URL for a given account.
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

  const { accountId } = req.query;
  const accountIdStr = Array.isArray(accountId) ? accountId[0] : accountId;

  if (!accountIdStr) {
    return res.status(400).json({ success: false, message: 'Account ID is required' });
  }

  try {
    const account = await prisma.tradeLockerAccount.findUnique({
      where: { id: accountIdStr },
      include: {
        user: {
          select: { email: true, firstName: true, lastName: true },
        },
      },
    });

    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    // Generate login URL based on server name
    const isDemo = account.server.toLowerCase().includes('demo');
    const loginUrl = isDemo
      ? 'https://demo.tradelocker.com'
      : 'https://live.tradelocker.com';

    return res.status(200).json({
      success: true,
      loginUrl,
      login: account.login,
      server: account.server,
    });
  } catch (error: any) {
    console.error('[TradeLocker] Error generating login URL:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate login URL',
    });
  }
}
