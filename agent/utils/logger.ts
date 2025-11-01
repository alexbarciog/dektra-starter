/**
 * Debug logging utilities for Claude <-> Tool interactions
 */

type LogLevel = "debug" | "info" | "warn" | "error";

interface LogContext {
  iteration?: number;
  toolName?: string;
  toolId?: string;
  workspaceId?: string;
  projectId?: string;
}

class Logger {
  private enabled: boolean;
  private level: LogLevel;

  constructor() {
    this.enabled = process.env.DEBUG === "1" || process.env.DEBUG === "true";
    this.level = (process.env.LOG_LEVEL as LogLevel) || "info";
  }

  private shouldLog(level: LogLevel): boolean {
    if (!this.enabled) return false;
    const levels: LogLevel[] = ["debug", "info", "warn", "error"];
    return levels.indexOf(level) >= levels.indexOf(this.level);
  }

  private formatMessage(level: LogLevel, message: string, context?: LogContext): string {
    const timestamp = new Date().toISOString();
    const ctx = context
      ? ` [${Object.entries(context)
          .filter(([_, v]) => v !== undefined)
          .map(([k, v]) => `${k}=${v}`)
          .join(", ")}]`
      : "";
    return `[${timestamp}] [${level.toUpperCase()}]${ctx} ${message}`;
  }

  debug(message: string, context?: LogContext) {
    if (this.shouldLog("debug")) {
      console.debug(this.formatMessage("debug", message, context));
    }
  }

  info(message: string, context?: LogContext) {
    if (this.shouldLog("info")) {
      console.log(this.formatMessage("info", message, context));
    }
  }

  warn(message: string, context?: LogContext) {
    if (this.shouldLog("warn")) {
      console.warn(this.formatMessage("warn", message, context));
    }
  }

  error(message: string, context?: LogContext, error?: Error) {
    if (this.shouldLog("error")) {
      console.error(this.formatMessage("error", message, context));
      if (error) {
        console.error(error);
      }
    }
  }

  /**
   * Log Claude -> Tool request
   */
  toolRequest(toolName: string, args: unknown, context?: LogContext) {
    this.debug(`🔧 Tool Request: ${toolName}`, { ...context, toolName });
    this.debug(`   Args: ${JSON.stringify(args, null, 2)}`, context);
  }

  /**
   * Log Tool -> Claude response
   */
  toolResponse(toolName: string, result: unknown, context?: LogContext) {
    const resultStr =
      typeof result === "string"
        ? result.substring(0, 200) + (result.length > 200 ? "..." : "")
        : JSON.stringify(result).substring(0, 200);
    this.debug(`✅ Tool Response: ${toolName}`, { ...context, toolName });
    this.debug(`   Result: ${resultStr}`, context);
  }

  /**
   * Log Tool error
   */
  toolError(toolName: string, error: Error, context?: LogContext) {
    this.error(`❌ Tool Error: ${toolName}`, { ...context, toolName }, error);
  }

  /**
   * Log Claude reasoning
   */
  claudeReasoning(text: string, context?: LogContext) {
    this.debug(`🧠 Claude Reasoning:`, context);
    this.debug(`   ${text.substring(0, 500)}${text.length > 500 ? "..." : ""}`, context);
  }
}

export const logger = new Logger();

