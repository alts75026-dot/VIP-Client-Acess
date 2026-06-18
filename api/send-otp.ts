// =============================================================================
// Vercel Serverless Function: POST /api/send-otp
// =============================================================================
// Sends OTP email via Brevo SMTP relay.
// =============================================================================

import type { VercelRequest, VercelResponse } from '@vercel/node';
import nodemailer from 'nodemailer';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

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
      message: 'SMTP credentials are not configured.',
    });
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: smtpUser, pass: smtpPass },
    tls: { rejectUnauthorized: false },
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
    return res.status(200).json({ success: true, message: 'Email sent successfully!' });
  } catch (error: any) {
    console.error('SMTP send error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}
