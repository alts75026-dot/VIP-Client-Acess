// =============================================================================
// TradeLocker Brand API — TypeScript Type Definitions
// =============================================================================
// All interfaces used by the TradeLocker service layer. These types model the
// Brand API contract (which is B2B-only; endpoints may vary per partner).
// =============================================================================

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Environment configuration required by the TradeLocker service. */
export interface TradeLockerConfig {
  /** Base URL for the Brand API (e.g. https://your-brand-api.tradelocker.com) */
  apiBaseUrl: string;
  /** Brand-level API key provided by TradeLocker */
  apiKey: string;
  /** Your unique brand identifier */
  brandId: string;
  /** Default trading server name */
  defaultServer: string;
  /** Default leverage for new accounts */
  defaultLeverage: number;
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

/** JWT authentication response from TradeLocker. */
export interface TradeLockerAuthResponse {
  accessToken: string;
  refreshToken: string;
  /** Token expiry in seconds */
  expiresIn: number;
}

// ---------------------------------------------------------------------------
// User Management
// ---------------------------------------------------------------------------

/** Request payload to create a new TradeLocker user. */
export interface TradeLockerCreateUserRequest {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  /** Phone number (optional but recommended) */
  phone?: string;
  /** Country code (ISO 3166-1 alpha-2) */
  country?: string;
}

/** Response after creating or finding a TradeLocker user. */
export interface TradeLockerCreateUserResponse {
  /** Unique TradeLocker user ID */
  userId: string;
  email: string;
  /** Whether the user already existed */
  alreadyExists: boolean;
}

// ---------------------------------------------------------------------------
// Account Management
// ---------------------------------------------------------------------------

/** Request payload to create a new trading account. */
export interface TradeLockerCreateAccountRequest {
  /** TradeLocker user ID to own this account */
  userId: string;
  /** Server name (e.g. "TradeLocker-Demo") */
  server: string;
  /** Account group / type (e.g. "standard", "pro") */
  accountType: string;
  /** Initial deposit / challenge balance in USD */
  initialBalance: number;
  /** Leverage ratio (e.g. 100 for 1:100) */
  leverage: number;
  /** Currency for the account */
  currency?: string;
  /** Optional label or description */
  label?: string;
}

/** Response after creating a trading account. */
export interface TradeLockerCreateAccountResponse {
  /** Unique trading account ID */
  accountId: string;
  /** Login number displayed to the user */
  login: string;
  /** Generated password for the trading platform */
  password: string;
  /** Server name */
  server: string;
  /** Account type/group */
  accountType: string;
  /** Initial balance */
  balance: number;
  /** Leverage string (e.g. "1:100") */
  leverage: string;
}

/** Detailed account information. */
export interface TradeLockerAccountInfo {
  accountId: string;
  login: string;
  server: string;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number;
  openPositionsCount: number;
  accountType: string;
  leverage: string;
  currency: string;
  status: string;
}

// ---------------------------------------------------------------------------
// Error Handling
// ---------------------------------------------------------------------------

/** Structured error returned by TradeLocker API. */
export interface TradeLockerApiError {
  /** HTTP status code */
  statusCode: number;
  /** Machine-readable error code (e.g. "USER_ALREADY_EXISTS") */
  errorCode: string;
  /** Human-readable error message */
  message: string;
  /** Additional details from the API */
  details?: Record<string, unknown>;
}

/** Custom error class for TradeLocker API errors. */
export class TradeLockerError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly details?: Record<string, unknown>;

  constructor(apiError: TradeLockerApiError) {
    super(apiError.message);
    this.name = 'TradeLockerError';
    this.statusCode = apiError.statusCode;
    this.errorCode = apiError.errorCode;
    this.details = apiError.details;
  }

  /** Check if the error indicates the user already exists (not a real failure). */
  isUserAlreadyExists(): boolean {
    return (
      this.errorCode === 'USER_ALREADY_EXISTS' ||
      this.errorCode === 'DUPLICATE_USER' ||
      this.statusCode === 409
    );
  }

  /** Check if the error is retryable (5xx or network issues). */
  isRetryable(): boolean {
    return this.statusCode >= 500 || this.statusCode === 429;
  }
}

// ---------------------------------------------------------------------------
// Internal Service Types
// ---------------------------------------------------------------------------

/** Options passed to the challenge provisioning flow. */
export interface ProvisionChallengeOptions {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  market: string;       // "Forex" | "Futures"
  steps: string;        // "Instant" | "1 Step" | "2 Step" | "3 Step" | "Crypto"
  accountType: string;  // "Standard" | "Pro"
  capitalSize: string;  // "$10,000" | "$25,000" | "$50,000" | "$100,000"
}

/** Result of a successful challenge provisioning. */
export interface ProvisionChallengeResult {
  tradeLockerUserId: string;
  accountId: string;
  login: string;
  password: string;
  server: string;
  accountType: string;
  challengeSize: string;
  balance: number;
}

/** Log entry structure for API request logging. */
export interface ApiLogEntry {
  timestamp: string;
  requestId: string;
  method: string;
  url: string;
  /** Milliseconds elapsed */
  duration: number;
  statusCode: number;
  success: boolean;
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Stripe Integration Types
// ---------------------------------------------------------------------------

/** Metadata attached to a Stripe Checkout Session. */
export interface ChallengeCheckoutMetadata {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  market: string;
  steps: string;
  accountType: string;
  capitalSize: string;
  challengeId: string;
}

/** Pricing map for challenge capital sizes. */
export interface ChallengePricing {
  capitalSize: string;
  priceUsd: number;
  balanceUsd: number;
}

/** Predefined pricing tiers. */
export const CHALLENGE_PRICING: ChallengePricing[] = [
  { capitalSize: '$10,000',  priceUsd: 99,  balanceUsd: 10000 },
  { capitalSize: '$25,000',  priceUsd: 229, balanceUsd: 25000 },
  { capitalSize: '$50,000',  priceUsd: 349, balanceUsd: 50000 },
  { capitalSize: '$100,000', priceUsd: 549, balanceUsd: 100000 },
];

// ---------------------------------------------------------------------------
// Dashboard Display Types
// ---------------------------------------------------------------------------

/** TradeLocker account as displayed on the user dashboard. */
export interface DashboardTradeLockerAccount {
  id: string;
  challengeSize: string;
  login: string;
  server: string;
  platform: string;
  accountType: string;
  status: string;
  createdAt: string;
}
