// =============================================================================
// TradeLocker API — Response Validators
// =============================================================================
// Validates that API responses contain the expected fields before the
// service layer processes them. This prevents downstream errors from
// malformed or unexpected API responses.
// =============================================================================

import type {
  TradeLockerAuthResponse,
  TradeLockerCreateUserResponse,
  TradeLockerCreateAccountResponse,
  TradeLockerAccountInfo,
} from './types.js';

/** Validation error thrown when a response doesn't match expected shape. */
export class ValidationError extends Error {
  public readonly field: string;
  public readonly receivedValue: unknown;

  constructor(message: string, field: string, receivedValue?: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
    this.receivedValue = receivedValue;
  }
}

/**
 * Assert that a value is a non-empty string.
 */
function assertString(value: unknown, fieldName: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ValidationError(
      `Expected "${fieldName}" to be a non-empty string, got: ${typeof value}`,
      fieldName,
      value
    );
  }
}

/**
 * Assert that a value is a finite number.
 */
function assertNumber(value: unknown, fieldName: string): asserts value is number {
  if (typeof value !== 'number' || !isFinite(value)) {
    throw new ValidationError(
      `Expected "${fieldName}" to be a finite number, got: ${typeof value}`,
      fieldName,
      value
    );
  }
}

// ---------------------------------------------------------------------------
// Response Validators
// ---------------------------------------------------------------------------

/**
 * Validate a JWT authentication response.
 * Ensures accessToken and refreshToken are present.
 */
export function validateAuthResponse(data: unknown): TradeLockerAuthResponse {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Auth response is not an object', 'response', data);
  }

  const obj = data as Record<string, unknown>;
  assertString(obj.accessToken, 'accessToken');
  assertString(obj.refreshToken, 'refreshToken');
  assertNumber(obj.expiresIn, 'expiresIn');

  return {
    accessToken: obj.accessToken as string,
    refreshToken: obj.refreshToken as string,
    expiresIn: obj.expiresIn as number,
  };
}

/**
 * Validate a create-user response.
 * Ensures userId and email are returned.
 */
export function validateCreateUserResponse(data: unknown): TradeLockerCreateUserResponse {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Create user response is not an object', 'response', data);
  }

  const obj = data as Record<string, unknown>;
  assertString(obj.userId, 'userId');
  assertString(obj.email, 'email');

  return {
    userId: obj.userId as string,
    email: obj.email as string,
    alreadyExists: Boolean(obj.alreadyExists),
  };
}

/**
 * Validate a create-account response.
 * Ensures accountId, login, password, and server are returned.
 */
export function validateCreateAccountResponse(data: unknown): TradeLockerCreateAccountResponse {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Create account response is not an object', 'response', data);
  }

  const obj = data as Record<string, unknown>;
  assertString(obj.accountId, 'accountId');
  assertString(obj.login, 'login');
  assertString(obj.password, 'password');
  assertString(obj.server, 'server');

  return {
    accountId: obj.accountId as string,
    login: obj.login as string,
    password: obj.password as string,
    server: obj.server as string,
    accountType: (obj.accountType as string) || 'Standard',
    balance: typeof obj.balance === 'number' ? obj.balance : 0,
    leverage: (obj.leverage as string) || '1:100',
  };
}

/**
 * Validate an account-info response.
 * Ensures all required fields are present.
 */
export function validateAccountInfoResponse(data: unknown): TradeLockerAccountInfo {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Account info response is not an object', 'response', data);
  }

  const obj = data as Record<string, unknown>;
  assertString(obj.accountId, 'accountId');
  assertString(obj.login, 'login');
  assertString(obj.server, 'server');

  return {
    accountId: obj.accountId as string,
    login: obj.login as string,
    server: obj.server as string,
    balance: typeof obj.balance === 'number' ? obj.balance : 0,
    equity: typeof obj.equity === 'number' ? obj.equity : 0,
    margin: typeof obj.margin === 'number' ? obj.margin : 0,
    freeMargin: typeof obj.freeMargin === 'number' ? obj.freeMargin : 0,
    marginLevel: typeof obj.marginLevel === 'number' ? obj.marginLevel : 0,
    openPositionsCount: typeof obj.openPositionsCount === 'number' ? obj.openPositionsCount : 0,
    accountType: (obj.accountType as string) || 'Standard',
    leverage: (obj.leverage as string) || '1:100',
    currency: (obj.currency as string) || 'USD',
    status: (obj.status as string) || 'active',
  };
}
