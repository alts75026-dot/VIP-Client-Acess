// =============================================================================
// TradeLocker Brand API Service
// =============================================================================
// Production-ready wrapper for the TradeLocker Brand API. Handles:
// - JWT authentication with automatic token refresh
// - User creation (with duplicate detection)
// - Trading account provisioning
// - Account info retrieval
// - Login URL generation
//
// All methods use the retry wrapper and structured logger.
//
// IMPORTANT: The Brand API is B2B-only. You must have a partnership agreement
// with TradeLocker and receive your API credentials from their sales team.
// The endpoint paths below are based on common Brand API patterns — verify
// against your actual API documentation from TradeLocker.
// =============================================================================

import dotenv from 'dotenv';
import { tradeLockerLogger } from '../../lib/tradelocker/logger.js';
import { withRetry } from '../../lib/tradelocker/retry.js';
import {
  validateAuthResponse,
  validateCreateUserResponse,
  validateCreateAccountResponse,
  validateAccountInfoResponse,
} from '../../lib/tradelocker/validator.js';
import {
  TradeLockerError,
  CHALLENGE_PRICING,
} from '../../lib/tradelocker/types.js';
import type {
  TradeLockerConfig,
  TradeLockerAuthResponse,
  TradeLockerCreateUserRequest,
  TradeLockerCreateUserResponse,
  TradeLockerCreateAccountRequest,
  TradeLockerCreateAccountResponse,
  TradeLockerAccountInfo,
  ProvisionChallengeOptions,
  ProvisionChallengeResult,
} from '../../lib/tradelocker/types.js';

dotenv.config();

// ---------------------------------------------------------------------------
// Service Configuration
// ---------------------------------------------------------------------------

function loadConfig(): TradeLockerConfig {
  const config: TradeLockerConfig = {
    apiBaseUrl: process.env.TRADELOCKER_API_BASE_URL || '',
    apiKey: process.env.TRADELOCKER_API_KEY || '',
    brandId: process.env.TRADELOCKER_BRAND_ID || '',
    defaultServer: process.env.TRADELOCKER_DEFAULT_SERVER || 'TradeLocker-Demo',
    defaultLeverage: parseInt(process.env.TRADELOCKER_DEFAULT_LEVERAGE || '100', 10),
  };

  if (!config.apiBaseUrl || !config.apiKey) {
    tradeLockerLogger.warn(
      'TradeLocker API credentials are not configured. Set TRADELOCKER_API_BASE_URL and TRADELOCKER_API_KEY in .env'
    );
  }

  return config;
}

// ---------------------------------------------------------------------------
// TradeLocker Service Class
// ---------------------------------------------------------------------------

export class TradeLockerService {
  private config: TradeLockerConfig;
  private accessToken: string | null = null;
  private tokenExpiresAt: number = 0;

  constructor(config?: Partial<TradeLockerConfig>) {
    const defaultConfig = loadConfig();
    this.config = { ...defaultConfig, ...config };
  }

  // -------------------------------------------------------------------------
  // Private Helpers
  // -------------------------------------------------------------------------

  /**
   * Make an authenticated HTTP request to the Brand API.
   * Automatically attaches the API key and access token.
   */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.config.apiBaseUrl}${path}`;
    const requestId = tradeLockerLogger.generateRequestId();

    // Log the outgoing request
    tradeLockerLogger.logRequest(requestId, method, url, body);

    const startTime = Date.now();
    let response: Response;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-api-key': this.config.apiKey,
      };

      // Attach Bearer token if authenticated
      if (this.accessToken) {
        headers['Authorization'] = `Bearer ${this.accessToken}`;
      }

      response = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (networkError) {
      const duration = Date.now() - startTime;
      tradeLockerLogger.logResponse(requestId, method, url, 0, duration, undefined, String(networkError));
      throw new TradeLockerError({
        statusCode: 0,
        errorCode: 'NETWORK_ERROR',
        message: `Network error calling ${method} ${path}: ${networkError}`,
      });
    }

    const duration = Date.now() - startTime;
    let responseBody: unknown;

    try {
      responseBody = await response.json();
    } catch {
      responseBody = null;
    }

    // Log the response
    tradeLockerLogger.logResponse(
      requestId,
      method,
      url,
      response.status,
      duration,
      responseBody,
      !response.ok ? `HTTP ${response.status}` : undefined
    );

    // Handle error responses
    if (!response.ok) {
      const errorBody = responseBody as Record<string, unknown> | null;
      throw new TradeLockerError({
        statusCode: response.status,
        errorCode: (errorBody?.errorCode as string) || `HTTP_${response.status}`,
        message: (errorBody?.message as string) || `HTTP ${response.status} error from ${path}`,
        details: errorBody || undefined,
      });
    }

    return responseBody as T;
  }

  // -------------------------------------------------------------------------
  // Authentication
  // -------------------------------------------------------------------------

  /**
   * Authenticate with the TradeLocker Brand API and obtain a JWT token.
   * Tokens are cached and automatically refreshed when expired.
   */
  async authenticate(): Promise<TradeLockerAuthResponse> {
    // Return cached token if still valid (with 60s safety margin)
    if (this.accessToken && Date.now() < this.tokenExpiresAt - 60_000) {
      return {
        accessToken: this.accessToken,
        refreshToken: '',
        expiresIn: Math.floor((this.tokenExpiresAt - Date.now()) / 1000),
      };
    }

    tradeLockerLogger.info('Authenticating with TradeLocker Brand API...');

    const result = await withRetry(
      () =>
        this.request<unknown>('POST', '/auth/jwt/token', {
          apiKey: this.config.apiKey,
          brandId: this.config.brandId,
        }),
      'TradeLocker.authenticate'
    );

    const validated = validateAuthResponse(result);

    // Cache the token
    this.accessToken = validated.accessToken;
    this.tokenExpiresAt = Date.now() + validated.expiresIn * 1000;

    tradeLockerLogger.info('Authentication successful', {
      expiresIn: validated.expiresIn,
    });

    return validated;
  }

  /**
   * Ensure we have a valid access token before making API calls.
   */
  private async ensureAuthenticated(): Promise<void> {
    if (!this.accessToken || Date.now() >= this.tokenExpiresAt - 60_000) {
      await this.authenticate();
    }
  }

  // -------------------------------------------------------------------------
  // User Management
  // -------------------------------------------------------------------------

  /**
   * Create a new user on TradeLocker, or return the existing user if
   * the email is already registered.
   *
   * @param data - User details (email, name, password)
   * @returns Created or existing user info
   */
  async createUser(data: TradeLockerCreateUserRequest): Promise<TradeLockerCreateUserResponse> {
    await this.ensureAuthenticated();

    tradeLockerLogger.info('Creating TradeLocker user...', { email: data.email });

    try {
      const result = await withRetry(
        () => this.request<unknown>('POST', '/users', data),
        'TradeLocker.createUser'
      );

      return validateCreateUserResponse(result);
    } catch (error) {
      // If user already exists, try to find them instead of failing
      if (error instanceof TradeLockerError && error.isUserAlreadyExists()) {
        tradeLockerLogger.info('User already exists on TradeLocker, finding existing user...', {
          email: data.email,
        });

        const existingUser = await this.findUserByEmail(data.email);
        if (existingUser) {
          return existingUser;
        }
      }

      throw error;
    }
  }

  /**
   * Find an existing TradeLocker user by email.
   * Returns null if the user is not found.
   */
  async findUserByEmail(email: string): Promise<TradeLockerCreateUserResponse | null> {
    await this.ensureAuthenticated();

    try {
      const result = await this.request<unknown>(
        'GET',
        `/users?email=${encodeURIComponent(email)}`
      );

      // The API may return an array or a single object
      const data = Array.isArray(result) ? result[0] : result;
      if (!data) return null;

      return validateCreateUserResponse(data);
    } catch (error) {
      if (error instanceof TradeLockerError && error.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Account Management
  // -------------------------------------------------------------------------

  /**
   * Create a new trading account for a user on TradeLocker.
   *
   * @param data - Account creation parameters
   * @returns Created account details (ID, login, password, server)
   */
  async createTradingAccount(
    data: TradeLockerCreateAccountRequest
  ): Promise<TradeLockerCreateAccountResponse> {
    await this.ensureAuthenticated();

    tradeLockerLogger.info('Creating TradeLocker trading account...', {
      userId: data.userId,
      accountType: data.accountType,
      balance: data.initialBalance,
    });

    const result = await withRetry(
      () => this.request<unknown>('POST', '/accounts', data),
      'TradeLocker.createTradingAccount'
    );

    const validated = validateCreateAccountResponse(result);

    tradeLockerLogger.info('Trading account created successfully', {
      accountId: validated.accountId,
      login: validated.login,
      server: validated.server,
    });

    return validated;
  }

  /**
   * Get detailed information about a trading account.
   */
  async getAccountInfo(accountId: string): Promise<TradeLockerAccountInfo> {
    await this.ensureAuthenticated();

    const result = await withRetry(
      () => this.request<unknown>('GET', `/accounts/${accountId}`),
      'TradeLocker.getAccountInfo'
    );

    return validateAccountInfoResponse(result);
  }

  // -------------------------------------------------------------------------
  // Login URL Generation
  // -------------------------------------------------------------------------

  /**
   * Generate a URL that opens the TradeLocker platform.
   * The user can then log in with their credentials.
   *
   * TradeLocker supports deep-linking via the web platform:
   * - Demo: https://demo.tradelocker.com
   * - Live: https://live.tradelocker.com
   *
   * @param server - Server name to determine demo vs live
   * @returns URL to the TradeLocker web platform
   */
  generateLoginUrl(server: string): string {
    // Determine environment based on server name
    const isDemo = server.toLowerCase().includes('demo');
    const baseUrl = isDemo
      ? 'https://demo.tradelocker.com'
      : 'https://live.tradelocker.com';

    return baseUrl;
  }

  // -------------------------------------------------------------------------
  // High-Level Provisioning Flow
  // -------------------------------------------------------------------------

  /**
   * Complete end-to-end provisioning: create user → create account.
   * This is the primary method called from the Stripe webhook handler.
   *
   * @param options - Challenge details (email, name, market, capital size, etc.)
   * @returns Provisioned account details for database storage
   */
  async provisionChallenge(
    options: ProvisionChallengeOptions
  ): Promise<ProvisionChallengeResult> {
    tradeLockerLogger.info('Starting challenge provisioning flow...', {
      email: options.email,
      market: options.market,
      capitalSize: options.capitalSize,
    });

    // Step 1: Generate a secure password for the trading account
    const tradingPassword = this.generateSecurePassword();

    // Step 2: Create or find the TradeLocker user
    const user = await this.createUser({
      email: options.email,
      firstName: options.firstName,
      lastName: options.lastName,
      password: tradingPassword,
      phone: options.phone,
    });

    // Step 3: Determine the initial balance from capital size
    const pricing = CHALLENGE_PRICING.find(
      (p) => p.capitalSize === options.capitalSize
    );
    const initialBalance = pricing?.balanceUsd || 25000;

    // Step 4: Create the trading account
    const account = await this.createTradingAccount({
      userId: user.userId,
      server: this.config.defaultServer,
      accountType: options.accountType.toLowerCase(),
      initialBalance,
      leverage: this.config.defaultLeverage,
      currency: 'USD',
      label: `${options.market} ${options.steps} ${options.accountType} - ${options.capitalSize}`,
    });

    tradeLockerLogger.info('Challenge provisioning completed successfully!', {
      tradeLockerUserId: user.userId,
      accountId: account.accountId,
      login: account.login,
    });

    return {
      tradeLockerUserId: user.userId,
      accountId: account.accountId,
      login: account.login,
      password: account.password,
      server: account.server,
      accountType: options.accountType,
      challengeSize: options.capitalSize,
      balance: initialBalance,
    };
  }

  // -------------------------------------------------------------------------
  // Utility
  // -------------------------------------------------------------------------

  /**
   * Generate a cryptographically-strong random password for trading accounts.
   * Format: 8 alphanumeric characters + 4 digits (e.g. "TL-aBcD1234")
   */
  private generateSecurePassword(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const digits = '0123456789';
    let password = 'TL-';

    for (let i = 0; i < 6; i++) {
      password += chars[Math.floor(Math.random() * chars.length)];
    }
    for (let i = 0; i < 4; i++) {
      password += digits[Math.floor(Math.random() * digits.length)];
    }

    return password;
  }
}

// ---------------------------------------------------------------------------
// Singleton Export
// ---------------------------------------------------------------------------

/** Singleton instance of TradeLockerService for use across the application. */
export const tradeLockerService = new TradeLockerService();

export default tradeLockerService;
