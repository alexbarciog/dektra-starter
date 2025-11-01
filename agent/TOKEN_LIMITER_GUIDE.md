# Token Usage Limiter Guide

## Overview

The Claude Code Agent now includes a **token usage limiter** that prevents excessive token consumption and provides graceful error messages to users.

## Features

### 1. **Per-Session Token Tracking**
- Tracks token usage per `userId` and `projectId` combination
- Accumulates tokens across all API calls within a session
- Stores usage statistics (total, remaining, percentage)

### 2. **Safe Token Limit**
- Configurable via environment variable: `MAX_TOKENS_PER_SESSION`
- Default: `20,000` tokens (~$0.20 for Claude Sonnet 4)
- Can be adjusted based on pricing and budget

### 3. **Automatic Limit Enforcement**
- Checks token limit **before** each Claude API call
- Stops execution gracefully when limit is exceeded
- Returns friendly user message instead of continuing

### 4. **Real-Time Monitoring**
- Logs token usage for each API call
- Warns when approaching limit (>80%)
- Emits UI warnings at 90% usage

### 5. **Graceful Error Handling**
- Stores limit exceeded events in memory
- Sends friendly messages to users (not technical errors)
- Preserves session context for debugging

## Configuration

### Environment Variable

Add to your `.env` file:

```bash
# Maximum tokens per user/project session (default: 20000)
MAX_TOKENS_PER_SESSION=20000
```

### Custom Limits

You can set different limits:
- **Low budget**: `10000` (~$0.10)
- **Standard**: `20000` (~$0.20) - **Default**
- **High budget**: `50000` (~$0.50)
- **No limit** (not recommended): `999999999`

## Usage

### Automatic Integration

The token limiter is **automatically integrated** into `planAndExecute()`:

1. **Before each API call**: Checks if limit is exceeded
2. **After each API call**: Tracks tokens from response
3. **When limit exceeded**: Returns friendly message and stops

### Manual Usage

```typescript
import {
  addTokenUsage,
  getTokenUsage,
  isTokenLimitExceeded,
  getRemainingTokens,
  getUsageStats,
  resetTokenUsage,
} from "./utils/tokens";

// Check limit before API call
if (isTokenLimitExceeded(userId, projectId)) {
  const stats = getUsageStats(userId, projectId);
  console.log(`Limit exceeded: ${stats.tokensUsed}/${stats.tokensLimit}`);
  return;
}

// Add tokens after API call
addTokenUsage(userId, projectId, totalTokens);

// Get usage stats
const stats = getUsageStats(userId, projectId);
console.log(`Usage: ${stats.percentageUsed.toFixed(1)}%`);
```

## API Response

When token limit is exceeded, the agent returns:

```typescript
{
  result: "I've reached the token usage limit for this session (20,000/20,000 tokens used). Please try again later, or contact support if you need a higher limit.",
  // ... other fields
}
```

## User Messages

### Normal Chat (User-Friendly)
```
⚠️ Token limit reached for this session. Please try again later or contact support if you need a higher limit.
```

### Developer Chat (Technical)
Includes detailed stats:
- `tokensUsed`: Total tokens consumed
- `tokensLimit`: Maximum allowed
- `percentageUsed`: Usage percentage
- `tokensRemaining`: Tokens left

## Monitoring

### Logs

Token usage is logged at multiple levels:

1. **Debug**: Each API call's token usage
2. **Warning**: When approaching limit (>80%)
3. **Error**: When limit is exceeded

### Memory Storage

Limit exceeded events are stored in project memory:

```typescript
{
  type: "limit_exceeded",
  message: "Token limit exceeded: 20000/20000 tokens used (100.0%)",
  timestamp: "2025-01-XX..."
}
```

## Reset Usage

### Reset Specific Session

```typescript
resetTokenUsage(userId, projectId);
```

### Clear All Usage

```typescript
clearAllUsage(); // Useful for testing
```

## Best Practices

1. **Set appropriate limits**: Based on your pricing tier and budget
2. **Monitor usage**: Check logs regularly for approaching limits
3. **Reset on session end**: Consider resetting usage when user logs out
4. **Adjust dynamically**: Can adjust limits per user tier (future enhancement)

## Example Flow

```
1. User sends request
2. Agent checks: isTokenLimitExceeded() → false
3. Agent calls Claude API
4. Agent tracks: addTokenUsage(userId, projectId, 1500)
5. Agent checks: getUsageStats() → { percentageUsed: 7.5% }
6. Agent continues...

[After many requests...]

1. User sends another request
2. Agent checks: isTokenLimitExceeded() → true
3. Agent logs warning
4. Agent emits friendly message to user
5. Agent returns graceful error
6. Execution stops ✅
```

## Troubleshooting

### Limit Not Enforcing

- Check `MAX_TOKENS_PER_SESSION` is set in `.env`
- Verify token tracking is running (check logs)
- Ensure `addTokenUsage()` is called after each API response

### Too Restrictive

- Increase `MAX_TOKENS_PER_SESSION` value
- Consider per-user limits (future feature)

### Not Tracking Accurately

- Check that `response.usage` exists in Claude API response
- Verify input/output tokens are being summed correctly
- Check logs for "TokenUsage" debug entries

## Future Enhancements

Potential improvements:
- **Per-user tier limits** (free vs. paid users)
- **Time-based reset** (daily/weekly limits)
- **Persistent storage** (database instead of in-memory)
- **Admin dashboard** (view usage across all users)
- **Auto-reset** (scheduled resets for sessions)

