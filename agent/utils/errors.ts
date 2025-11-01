/**
 * Shared error handling utilities
 */

export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly service: string,
    public readonly operation: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = "ServiceError";
  }

  toJSON() {
    return {
      error: this.name,
      service: this.service,
      operation: this.operation,
      message: this.message,
      cause: this.cause instanceof Error ? this.cause.message : String(this.cause),
    };
  }
}

/**
 * Wrap async service calls with consistent error handling
 */
export async function withErrorHandling<T>(
  service: string,
  operation: string,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError(
      error.message || "Unknown error",
      service,
      operation,
      error
    );
  }
}

/**
 * Validate required environment variables
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new ServiceError(`Missing required environment variable: ${name}`, "config", "env_validation");
  }
  return value;
}

