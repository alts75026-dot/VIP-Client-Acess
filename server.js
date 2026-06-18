// =============================================================================
// Alt-Mash Trader VIP Portal — Express Backend Server
// =============================================================================
// Routes:
//   POST /api/send-otp              — Send email OTP (existing)
//   POST /api/stripe/webhook        — Stripe webhook handler
//   POST /api/stripe/create-checkout — Create Stripe Checkout Session
//   GET  /api/tradelocker/accounts/:email — Get user's TL accounts
//   GET  /api/tradelocker/login-url/:accountId — Get TL login URL
// =============================================================================

import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const app = express();

// ---------------------------------------------------------------------------
// IMPORTANT: Stripe webhook needs raw body, so we set up the raw body parser
// BEFORE the JSON parser. The JSON parser is skipped for the webhook route.
// ---------------------------------------------------------------------------

// Raw body parser for Stripe webhook (must come before express.json)
app.post(
  '/api/stripe/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    // Dynamically import the services (they use ESM + TypeScript compiled)
    let verifyWebhookSignature, extractChallengeMetadata;
    let findOrCreateUser, createChallenge, createOrder, createTradeLockerAccount;
    let updateChallengeStatus, findOrderByStripeEventId;
    let tradeLockerService;

    try {
      const stripeService = await import('./services/stripe/stripe.service.js');
      verifyWebhookSignature = stripeService.verifyWebhookSignature;
      extractChallengeMetadata = stripeService.extractChallengeMetadata;

      const dbQueries = await import('./lib/db/queries.js');
      findOrCreateUser = dbQueries.findOrCreateUser;
      createChallenge = dbQueries.createChallenge;
      createOrder = dbQueries.createOrder;
      createTradeLockerAccount = dbQueries.createTradeLockerAccount;
      updateChallengeStatus = dbQueries.updateChallengeStatus;
      findOrderByStripeEventId = dbQueries.findOrderByStripeEventId;

      const tlService = await import('./services/tradelocker/tradelocker.service.js');
      tradeLockerService = tlService.tradeLockerService;
    } catch (importError) {
      console.error('[Webhook] Failed to import services:', importError);
      return res.status(500).json({ error: 'Server configuration error' });
    }

    // Step 1: Verify webhook signature
    const signature = req.headers['stripe-signature'];
    if (!signature) {
      console.error('[Webhook] Missing stripe-signature header');
      return res.status(400).json({ error: 'Missing stripe-signature header' });
    }

    let event;
    try {
      event = verifyWebhookSignature(req.body, signature);
    } catch (err) {
      console.error('[Webhook] Signature verification failed:', err.message);
      return res.status(400).json({ error: `Webhook signature verification failed: ${err.message}` });
    }

    // Step 2: Only process checkout.session.completed events
    if (event.type !== 'checkout.session.completed') {
      console.log(`[Webhook] Ignoring event type: ${event.type}`);
      return res.status(200).json({ received: true, ignored: true });
    }

    const session = event.data.object;

    // Step 3: Idempotency check — don't process the same event twice
    try {
      const existingOrder = await findOrderByStripeEventId(event.id);
      if (existingOrder) {
        console.log(`[Webhook] Event ${event.id} already processed. Skipping.`);
        return res.status(200).json({ received: true, duplicate: true });
      }
    } catch (err) {
      console.warn('[Webhook] Idempotency check failed (non-critical):', err.message);
    }

    // Step 4: Extract metadata
    const metadata = extractChallengeMetadata(session);
    console.log('[Webhook] Processing checkout.session.completed:', {
      email: metadata.email,
      capitalSize: metadata.capitalSize,
      market: metadata.market,
    });

    try {
      // Step 5: Find or create the user in our database
      const user = await findOrCreateUser({
        email: metadata.email,
        firstName: metadata.firstName,
        lastName: metadata.lastName,
        phone: metadata.phone,
      });

      // Step 6: Determine price from capital size
      const priceMap = {
        '$10,000': 99,
        '$25,000': 229,
        '$50,000': 349,
        '$100,000': 549,
      };
      const price = priceMap[metadata.capitalSize] || 229;

      // Step 7: Create the challenge record
      const challenge = await createChallenge({
        userId: user.id,
        market: metadata.market,
        steps: metadata.steps,
        accountType: metadata.accountType,
        capitalSize: metadata.capitalSize,
        price: price,
        status: 'active',
      });

      // Step 8: Create the order record
      await createOrder({
        challengeId: challenge.id,
        userId: user.id,
        stripePaymentId: session.id,
        stripeCustomerId: session.customer || null,
        amount: price,
        currency: 'usd',
        status: 'succeeded',
        stripeEventId: event.id,
      });

      // Step 9: Provision the TradeLocker account
      let tlResult = null;
      try {
        tlResult = await tradeLockerService.provisionChallenge({
          email: metadata.email,
          firstName: metadata.firstName,
          lastName: metadata.lastName,
          phone: metadata.phone,
          market: metadata.market,
          steps: metadata.steps,
          accountType: metadata.accountType,
          capitalSize: metadata.capitalSize,
        });

        // Step 10: Save the TradeLocker account to our database
        await createTradeLockerAccount({
          challengeId: challenge.id,
          userId: user.id,
          tradeLockerUserId: tlResult.tradeLockerUserId,
          accountId: tlResult.accountId,
          login: tlResult.login,
          password: tlResult.password,
          server: tlResult.server,
          accountType: tlResult.accountType,
          challengeSize: tlResult.challengeSize,
          status: 'active',
        });

        console.log('[Webhook] ✓ Challenge provisioned successfully:', {
          challengeId: challenge.id,
          login: tlResult.login,
          server: tlResult.server,
        });
      } catch (tlError) {
        // TradeLocker provisioning failed — mark challenge as needing attention
        // but don't fail the webhook (payment was successful)
        console.error('[Webhook] ⚠ TradeLocker provisioning failed:', tlError.message);
        await updateChallengeStatus(challenge.id, 'provisioning_failed');

        // TODO: Queue for retry or send admin notification
      }

      return res.status(200).json({ received: true, success: true });
    } catch (err) {
      console.error('[Webhook] Error processing payment:', err);
      // Return 200 to Stripe anyway to prevent retries of a broken flow
      return res.status(200).json({ received: true, error: err.message });
    }
  }
);

// Standard JSON body parser for all other routes
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

// =============================================================================
// ROUTE: POST /api/send-otp (Existing OTP email sender)
// =============================================================================
app.post('/api/send-otp', async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
  }

  const smtpHost = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
  const smtpPort = parseInt(process.env.SMTP_PORT || '587');
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpEmail = process.env.SMTP_EMAIL || smtpUser;

  if (!smtpUser || !smtpPass) {
    return res.status(500).json({
      success: false,
      message: 'SMTP credentials (SMTP_USER, SMTP_PASS) are not configured in the .env file. Real emails cannot be sent.'
    });
  }

  // Configure Nodemailer transporter (Generic SMTP)
  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465, // true for 465, false for 587
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    tls: {
      rejectUnauthorized: false // Helps prevent SSL handshake failures on some relays
    }
  });

  const mailOptions = {
    from: `"Alt-Mash Trader" <${smtpEmail}>`,
    to: email,
    subject: 'Alt-Mash Trader VIP Account - Email Verification OTP',
    html: `
      <div style="font-family: Arial, sans-serif; background-color: #050D1A; color: #F0E8D0; padding: 40px; border-radius: 16px; border: 1px solid rgba(201, 168, 76, 0.2); max-width: 500px; margin: 0 auto; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
        <h2 style="color: #C9A84C; border-bottom: 2px solid rgba(201, 168, 76, 0.2); padding-bottom: 15px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: bold; margin-top: 0;">
          Alt-Mash Trader
        </h2>
        <p style="font-size: 1rem; color: #8A8FA8; margin-top: 20px; line-height: 1.5;">
          Welcome to the elite VIP trading club. Use the OTP code below to verify your email address and continue your registration:
        </p>
        <div style="font-size: 2.2rem; font-weight: 800; text-align: center; color: #F0D080; background: rgba(201, 168, 76, 0.1); border: 1px dashed rgba(201, 168, 76, 0.4); padding: 15px; border-radius: 8px; margin: 30px 0; letter-spacing: 0.1em; font-family: monospace;">
          ${otp}
        </div>
        <p style="font-size: 0.8rem; color: #8A8FA8; line-height: 1.5;">
          This OTP code is valid for 10 minutes. Please do not share this code with anyone.
        </p>
        <div style="border-top: 1px solid rgba(201, 168, 76, 0.1); margin-top: 30px; padding-top: 15px; font-size: 0.75rem; color: #8A8FA8; text-align: center;">
          © 2026 Alt-Mash Trader. Premium Investment Platform.
        </div>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    res.status(200).json({ success: true, message: 'Email sent successfully!' });
  } catch (error) {
    console.error('SMTP send error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================================
// ROUTE: POST /api/stripe/create-checkout
// =============================================================================
// Creates a Stripe Checkout Session for challenge purchase.
// Called from the frontend purchase modal.
// =============================================================================
app.post('/api/stripe/create-checkout', async (req, res) => {
  const { email, firstName, lastName, phone, market, steps, accountType, capitalSize } = req.body;

  if (!email || !market || !steps || !accountType || !capitalSize) {
    return res.status(400).json({
      success: false,
      message: 'Missing required fields: email, market, steps, accountType, capitalSize',
    });
  }

  try {
    const { createCheckoutSession } = await import('./services/stripe/stripe.service.js');
    const { findOrCreateUser, createChallenge: createChallengeRecord } = await import('./lib/db/queries.js');

    // Create user and challenge record in pending state
    const user = await findOrCreateUser({ email, firstName, lastName, phone });

    const priceMap = {
      '$10,000': 99,
      '$25,000': 229,
      '$50,000': 349,
      '$100,000': 549,
    };
    const price = priceMap[capitalSize] || 229;

    const challenge = await createChallengeRecord({
      userId: user.id,
      market,
      steps,
      accountType,
      capitalSize,
      price,
      status: 'pending',
    });

    // Create the Stripe Checkout Session
    const origin = req.headers.origin || `http://localhost:${PORT}`;
    const { sessionId, url } = await createCheckoutSession(
      {
        userId: user.id,
        email,
        firstName: firstName || '',
        lastName: lastName || '',
        phone,
        market,
        steps,
        accountType,
        capitalSize,
        challengeId: challenge.id,
      },
      `${origin}/?payment=success&challengeId=${challenge.id}`,
      `${origin}/?payment=cancelled`
    );

    res.status(200).json({
      success: true,
      sessionId,
      url,
      challengeId: challenge.id,
    });
  } catch (error) {
    console.error('[Checkout] Error creating checkout session:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create checkout session',
    });
  }
});

// =============================================================================
// ROUTE: GET /api/tradelocker/accounts/:email
// =============================================================================
// Returns all TradeLocker accounts for a given user email.
// Called by the dashboard to display account cards.
// =============================================================================
app.get('/api/tradelocker/accounts/:email', async (req, res) => {
  const { email } = req.params;

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email is required' });
  }

  try {
    const { getTradeLockerAccountsByEmail } = await import('./lib/db/queries.js');
    const accounts = await getTradeLockerAccountsByEmail(email);

    // Transform for frontend consumption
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

    res.status(200).json({ success: true, accounts: formatted });
  } catch (error) {
    console.error('[TradeLocker] Error fetching accounts:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch trading accounts',
    });
  }
});

// =============================================================================
// ROUTE: GET /api/tradelocker/login-url/:accountId
// =============================================================================
// Returns the login URL for the TradeLocker platform.
// Called when user clicks "Open TradeLocker".
// =============================================================================
app.get('/api/tradelocker/login-url/:accountId', async (req, res) => {
  const { accountId } = req.params;

  if (!accountId) {
    return res.status(400).json({ success: false, message: 'Account ID is required' });
  }

  try {
    const { getTradeLockerAccountById } = await import('./lib/db/queries.js');
    const { tradeLockerService } = await import('./services/tradelocker/tradelocker.service.js');

    const account = await getTradeLockerAccountById(accountId);

    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    const loginUrl = tradeLockerService.generateLoginUrl(account.server);

    res.status(200).json({
      success: true,
      loginUrl,
      login: account.login,
      server: account.server,
    });
  } catch (error) {
    console.error('[TradeLocker] Error generating login URL:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate login URL',
    });
  }
});

// =============================================================================
// Start Server
// =============================================================================
app.listen(PORT, () => {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`  Alt-Mash Trader VIP Portal — Backend Server`);
  console.log(`  Running on http://localhost:${PORT}`);
  console.log(`${'='.repeat(60)}`);
  console.log(`  Routes:`);
  console.log(`    POST /api/send-otp`);
  console.log(`    POST /api/stripe/webhook`);
  console.log(`    POST /api/stripe/create-checkout`);
  console.log(`    GET  /api/tradelocker/accounts/:email`);
  console.log(`    GET  /api/tradelocker/login-url/:accountId`);
  console.log(`${'='.repeat(60)}\n`);
});
