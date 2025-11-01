/**
 * Token Usage Tracker for Claude Code Agent
 * 
 * Purpose:
 * - Track token usage per user/project session
 * - Enforce safe token limits to prevent excessive costs
 * - Provide usage statistics and reset functionality
 */

type UsageRecord = {
  userId: string;
  projectId: string;
  tokensUsed: number;
  lastReset: number;
  firstUsed: number;
};

const usageMap = new Map<string, UsageRecord>();

/**
 * Get the usage key for a user/project pair
 */
function getUsageKey(userId: string, projectId: string): string {
  return `${userId}:${projectId}`;
}

/**
 * Get the maximum tokens allowed per session
 * For the first request, allows 100,000 tokens; for subsequent requests, uses 20,000 (or env var)
 * For new app builds, allows unlimited tokens (10,000,000)
 * 
 * NOTE: This function is global state-aware but requires explicit isNewAppBuild parameter
 * The agent must pass isNewAppBuild=true when checking limits during new app builds
 */
export function getMaxTokensPerSession(userId?: string, projectId?: string, isNewAppBuild?: boolean): number {
  // If this is a new app build, allow unlimited tokens
  if (isNewAppBuild) {
    return 10000000; // 10 million tokens for app generation
  }
  
  // Check if this is the first request (no tokens used yet)
  if (userId && projectId) {
    const tokensUsed = getTokenUsage(userId, projectId);
    if (tokensUsed === 0) {
      // First request: allow 100,000 tokens
      return 100000;
    }
  }
  
  // Subsequent requests: use configured limit or default 20,000
  const envValue = process.env.MAX_TOKENS_PER_SESSION;
  if (envValue) {
    const parsed = parseInt(envValue, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  // Default: 20,000 tokens (~$0.20 for Claude Sonnet 4)
  return 20000;
}

/**
 * Add token usage for a user/project session
 */
export function addTokenUsage(userId: string, projectId: string, tokens: number): void {
  const key = getUsageKey(userId, projectId);
  const now = Date.now();
  const existing = usageMap.get(key);
  
  if (existing) {
    existing.tokensUsed += tokens;
    // Keep firstUsed timestamp unchanged
  } else {
    usageMap.set(key, {
      userId,
      projectId,
      tokensUsed: tokens,
      lastReset: now,
      firstUsed: now,
    });
  }
}

/**
 * Get current token usage for a user/project session
 */
export function getTokenUsage(userId: string, projectId: string): number {
  const key = getUsageKey(userId, projectId);
  return usageMap.get(key)?.tokensUsed || 0;
}

/**
 * Reset token usage for a user/project session
 */
export function resetTokenUsage(userId: string, projectId: string): void {
  const key = getUsageKey(userId, projectId);
  const now = Date.now();
  const existing = usageMap.get(key);
  
  usageMap.set(key, {
    userId,
    projectId,
    tokensUsed: 0,
    lastReset: now,
    firstUsed: existing?.firstUsed || now,
  });
}

/**
 * Check if token limit has been exceeded
 */
export function isTokenLimitExceeded(userId: string, projectId: string): boolean {
  const used = getTokenUsage(userId, projectId);
  const limit = getMaxTokensPerSession(userId, projectId);
  return used >= limit;
}

/**
 * Get remaining tokens before limit
 */
export function getRemainingTokens(userId: string, projectId: string): number {
  const used = getTokenUsage(userId, projectId);
  const limit = getMaxTokensPerSession(userId, projectId);
  return Math.max(0, limit - used);
}

/**
 * Get usage statistics for a user/project session
 */
export function getUsageStats(userId: string, projectId: string, isNewAppBuild?: boolean): {
  tokensUsed: number;
  tokensLimit: number;
  tokensRemaining: number;
  percentageUsed: number;
  firstUsed: number;
  lastReset: number;
} {
  const key = getUsageKey(userId, projectId);
  const record = usageMap.get(key);
  const limit = getMaxTokensPerSession(userId, projectId, isNewAppBuild);
  const used = record?.tokensUsed || 0;
  const remaining = Math.max(0, limit - used);
  const percentage = limit > 0 ? (used / limit) * 100 : 0;
  
  return {
    tokensUsed: used,
    tokensLimit: limit,
    tokensRemaining: remaining,
    percentageUsed: percentage,
    firstUsed: record?.firstUsed || Date.now(),
    lastReset: record?.lastReset || Date.now(),
  };
}

/**
 * Clear all usage records (useful for testing or admin operations)
 */
export function clearAllUsage(): void {
  usageMap.clear();
}

/**
 * Clear usage for a specific user/project
 */
export function clearUsage(userId: string, projectId: string): void {
  const key = getUsageKey(userId, projectId);
  usageMap.delete(key);
}
