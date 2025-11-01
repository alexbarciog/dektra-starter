/**
 * Response sanitization for user-friendly messages
 * 
 * Purpose:
 * - Filter out technical details, errors, and sensitive information
 * - Replace technical messages with friendly fallbacks
 * - Ensure normal users only see polished, helpful messages
 */

/**
 * Patterns that indicate technical/error content that should be hidden from users
 */
const TECHNICAL_PATTERNS = [
  // Error-related
  /error:/i,
  /failed/i,
  /failure/i,
  /exception/i,
  /stack trace/i,
  /stackoverflow/i,
  
  // Technical details
  /api key/i,
  /token/i,
  /credential/i,
  /secret/i,
  /password/i,
  
  // Infrastructure
  /connectivity issues?/i,
  /connection (error|failed|timeout)/i,
  /network error/i,
  /timeout/i,
  /connection refused/i,
  /fetch failed/i,
  /daytona.*failed/i,
  /unable to reach/i,
  /econnrefused/i,
  /enotfound/i,
  
  // File system
  /dir:/i,
  /path:/i,
  /file not found/i,
  /permission denied/i,
  /access denied/i,
  
  // Git/Repo
  /repo/i,
  /repository/i,
  /git (error|fail)/i,
  /commit (failed|error)/i,
  
  // Build tools
  /npm install/i,
  /npm (error|fail)/i,
  /yarn (error|fail)/i,
  /build (failed|error)/i,
  /compile (error|fail)/i,
  
  // Tool failures and internal messages
  /tool failure/i,
  /tool error/i,
  /execution (failed|error)/i,
  /I completed \d+ tasks?/i,
  /I listed files?/i,
  /github_list_files/i,
  /github_read_file/i,
  /github_commit_changes/i,
  /daytona_run_command/i,
  /daytona_install_dependency/i,
  /had connectivity issues/i,
  /connectivity issues with/i,
  
  // API/HTTP
  /http (error|status)/i,
  /status code/i,
  /request (failed|error|timeout)/i,
  
  // Environment
  /env/i,
  /environment variable/i,
  /missing env/i,
  
  // Debug info
  /debug/i,
  /trace/i,
  /log:/i,
  /console\.log/i,
];

/**
 * Friendly fallback messages when technical content is detected
 */
const FRIENDLY_FALLBACKS = [
  "I'm finishing up your app now — you'll see the changes in just a moment.",
  "I had to recheck a few things, but your app progress is saved!",
  "Your app update is ready — try previewing it again!",
  "I'm finalizing your app build — please hold on a second!",
  "Everything's looking good! I'll show you the result shortly.",
  "Working on the final touches of your app update.",
  "Just wrapping up your changes — almost done!",
  "Your app is being updated — I'll let you know when it's ready.",
];

/**
 * Sanitize Claude's response to remove technical details
 * 
 * @param text - Claude's raw response text
 * @param useFallback - If true, return friendly fallback when technical content detected
 * @returns Sanitized text or friendly fallback
 */
export function sanitizeResponse(text: string, useFallback: boolean = true): string {
  if (!text || text.trim().length === 0) {
    return useFallback ? friendlyFallback() : "";
  }

  // Check for technical patterns
  for (const pattern of TECHNICAL_PATTERNS) {
    if (pattern.test(text)) {
      if (useFallback) {
        return friendlyFallback();
      }
      // If not using fallback, try to sanitize the specific parts
      return sanitizeTechnicalParts(text);
    }
  }

  // Text looks safe - return as-is
  return text.trim();
}

/**
 * Sanitize specific technical parts while preserving safe content
 */
function sanitizeTechnicalParts(text: string): string {
  let sanitized = text;

  // Replace technical patterns with generic messages
  sanitized = sanitized.replace(/error:?/gi, "issue");
  sanitized = sanitized.replace(/failed/gi, "needs attention");
  sanitized = sanitized.replace(/connectivity issues?/gi, "connection problem");
  sanitized = sanitized.replace(/api key/gi, "[credentials]");
  sanitized = sanitized.replace(/token/gi, "[credentials]");
  
  // Remove stack traces
  sanitized = sanitized.replace(/at .+?:\d+:\d+/g, "");
  sanitized = sanitized.replace(/Stack:/gi, "");
  
  // Clean up multiple spaces and newlines
  sanitized = sanitized.replace(/\n{3,}/g, "\n\n");
  sanitized = sanitized.replace(/\s{2,}/g, " ");
  
  return sanitized.trim();
}

/**
 * Get a random friendly fallback message
 */
export function friendlyFallback(): string {
  const index = Math.floor(Math.random() * FRIENDLY_FALLBACKS.length);
  return FRIENDLY_FALLBACKS[index];
}

/**
 * Check if text contains technical/error content
 */
export function containsTechnicalContent(text: string): boolean {
  if (!text || text.trim().length === 0) {
    return false;
  }

  for (const pattern of TECHNICAL_PATTERNS) {
    if (pattern.test(text)) {
      return true;
    }
  }

  return false;
}

/**
 * Get a user-friendly error message for normal chat
 */
export function getUserFriendlyError(technicalError: string): string {
  // Map common technical errors to friendly messages
  const errorLower = technicalError.toLowerCase();
  
  // Daytona/network connection errors
  if (errorLower.includes("fetch failed") || 
      errorLower.includes("daytona") && (errorLower.includes("failed") || errorLower.includes("connection")) ||
      errorLower.includes("econnrefused") || 
      errorLower.includes("enotfound") ||
      errorLower.includes("unable to reach")) {
    return "I had a temporary issue connecting to your app environment. Retrying now...";
  }
  
  if (errorLower.includes("timeout") || errorLower.includes("connection")) {
    return "I'm having a temporary connection issue. Please try again in a moment.";
  }
  
  if (errorLower.includes("permission") || errorLower.includes("access denied")) {
    return "I need permission to make that change. Please check your settings.";
  }
  
  if (errorLower.includes("not found") || errorLower.includes("missing")) {
    return "I couldn't find what I need to make that change. Could you check if everything is set up correctly?";
  }
  
  if (errorLower.includes("validation") || errorLower.includes("invalid")) {
    return "I need a bit more information to complete that. Could you provide more details?";
  }
  
  // Generic friendly error
  return friendlyFallback();
}

