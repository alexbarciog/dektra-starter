/**
 * Centralized logging system for Claude Code Agent
 * 
 * Purpose:
 * - Record all Claude actions, tool calls, and errors internally
 * - Support future persistence (DB, S3, Logtail, etc.)
 * - Provide structured logs for debugging and monitoring
 */

export enum LogLevel {
  INFO = "info",
  WARN = "warn",
  ERROR = "error",
  DEBUG = "debug",
}

export type LogEntry = {
  level: LogLevel;
  context: string;
  data?: any;
  timestamp: string;
  userId?: string;
  projectId?: string;
};

// In-memory log store (TODO: extend to persistent store - DB, S3, Logtail, etc.)
const logStore: LogEntry[] = [];
const MAX_LOGS = 1000; // Keep last 1000 logs in memory

/**
 * Log an event with structured data
 */
export async function logEvent(
  level: LogLevel,
  context: string,
  data?: any,
  metadata?: { userId?: string; projectId?: string }
): Promise<void> {
  const entry: LogEntry = {
    level,
    context,
    data,
    timestamp: new Date().toISOString(),
    userId: metadata?.userId,
    projectId: metadata?.projectId,
  };

  // Store in memory
  logStore.push(entry);
  if (logStore.length > MAX_LOGS) {
    logStore.shift(); // Remove oldest entry
  }

  // Console output with structured format
  const prefix = `[${entry.level.toUpperCase()}]`;
  const timestamp = new Date(entry.timestamp).toISOString().split('T')[1].slice(0, -1);
  const contextStr = `[${entry.context}]`;
  const dataStr = data ? (typeof data === 'object' ? JSON.stringify(data, null, 2) : String(data)) : '';
  
  if (level === LogLevel.ERROR) {
    console.error(`${prefix} ${timestamp} ${contextStr}`, dataStr);
  } else if (level === LogLevel.WARN) {
    console.warn(`${prefix} ${timestamp} ${contextStr}`, dataStr);
  } else if (level === LogLevel.DEBUG) {
    console.debug(`${prefix} ${timestamp} ${contextStr}`, dataStr);
  } else {
    console.log(`${prefix} ${timestamp} ${contextStr}`, dataStr);
  }

  // TODO: Extend to persistent store (DB, S3, Logtail, etc.)
  // Example:
  // if (process.env.LOG_TAIL_TOKEN) {
  //   await sendToLogtail(entry);
  // }
}

/**
 * Convenience methods for different log levels
 */
export async function logInfo(context: string, data?: any, metadata?: { userId?: string; projectId?: string }) {
  await logEvent(LogLevel.INFO, context, data, metadata);
}

export async function logWarn(context: string, data?: any, metadata?: { userId?: string; projectId?: string }) {
  await logEvent(LogLevel.WARN, context, data, metadata);
}

export async function logError(context: string, data?: any, metadata?: { userId?: string; projectId?: string }) {
  await logEvent(LogLevel.ERROR, context, data, metadata);
}

export async function logDebug(context: string, data?: any, metadata?: { userId?: string; projectId?: string }) {
  await logEvent(LogLevel.DEBUG, context, data, metadata);
}

/**
 * Get logs for a specific context (useful for debugging)
 */
export function getLogs(context?: string, level?: LogLevel, limit?: number): LogEntry[] {
  let filtered = logStore;
  
  if (context) {
    filtered = filtered.filter(entry => entry.context === context);
  }
  
  if (level) {
    filtered = filtered.filter(entry => entry.level === level);
  }
  
  if (limit) {
    filtered = filtered.slice(-limit);
  }
  
  return filtered;
}

/**
 * Clear all logs (useful for testing or cleanup)
 */
export function clearLogs(): void {
  logStore.length = 0;
}

/**
 * Export logs for persistence or debugging
 */
export function exportLogs(): LogEntry[] {
  return [...logStore];
}

