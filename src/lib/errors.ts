export type ErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, statusCode?: number) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode ?? defaultStatusForCode(code);
  }
}

function defaultStatusForCode(code: ErrorCode): number {
  switch (code) {
    case 'INVALID_INPUT':
      return 400;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
      return 409;
    case 'RATE_LIMITED':
      return 429;
    case 'SERVICE_UNAVAILABLE':
      return 503;
    case 'TIMEOUT':
      return 504;
    case 'INTERNAL_ERROR':
      return 500;
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

/**
 * Maps database / Neon / PGlite errors to generic safe AppErrors without ever
 * leaking SQL statements, table/column details, connection strings, or stack traces.
 */
export function mapDbError(err: unknown): AppError {
  if (isAppError(err)) {
    return err;
  }

  const pgCode = extractPgCode(err);
  switch (pgCode) {
    case '22023':
    case '22P02':
    case '23502':
    case '23503':
    case '23514':
      return new AppError('INVALID_INPUT', 'The request could not be validated.');
    case '23505':
      return new AppError('CONFLICT', 'A matching record already exists.');
    case '42501':
      return new AppError('FORBIDDEN', 'This operation is not permitted.');
    case '57014':
      return new AppError('TIMEOUT', 'The request took too long to complete.');
    default:
      break;
  }

  if (err instanceof Error && err.name === 'TimeoutError') {
    return new AppError('TIMEOUT', 'The request took too long to complete.');
  }

  return new AppError('INTERNAL_ERROR', 'Something went wrong. Please try again shortly.');
}

function extractPgCode(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  if ('code' in err && typeof err.code === 'string') {
    return err.code;
  }
  if ('cause' in err && typeof err.cause === 'object' && err.cause !== null) {
    const cause = err.cause as { code?: unknown };
    if (typeof cause.code === 'string') {
      return cause.code;
    }
  }
  return undefined;
}
