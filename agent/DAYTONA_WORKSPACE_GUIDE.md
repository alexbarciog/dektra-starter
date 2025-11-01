# Daytona Workspace Auto-Creation Guide

## Overview

The Claude Code Agent now **automatically creates and manages Daytona isolated environments** for each project. This ensures builds, tests, and previews run in isolated containers without manual setup.

## How It Works

### 1. **Automatic Workspace Creation**

When a new project starts (`planAndExecute()`):

1. ✅ **Auto-creates workspace** if it doesn't exist
2. ✅ **Verifies existing workspace** in memory before creating new one
3. ✅ **Tests Daytona connection** before attempting creation
4. ✅ **Saves workspace ID** to memory for future use
5. ✅ **Handles failures gracefully** (warns but doesn't fail project)

### 2. **Workspace Persistence**

- Workspace ID is stored in memory: `daytonaWorkspaceId`
- Scoped to `userId` + `projectId` (isolated per project)
- Verified on each use (checks if workspace still exists)
- Recreated automatically if deleted or missing

### 3. **Auto-Workspace in Tools**

All Daytona tools now **automatically use the project workspace** if `workspaceId` is not provided:

- `daytona_run_command(command)` - workspaceId optional
- `daytona_install_dependency(package)` - workspaceId optional  
- `daytona_run_tests()` - workspaceId optional
- `daytona_get_logs()` - workspaceId optional
- `daytona_preview_web()` - workspaceId optional

Claude can call these tools **without providing workspaceId** - the system will use the project's workspace automatically.

## Implementation Details

### `ensureProjectWorkspace()` Function

**Location:** `/agent/services/daytona.ts`

**Flow:**
1. Check memory for existing `daytonaWorkspaceId`
2. If found, verify workspace exists on Daytona API
3. If verified, return existing workspace ID
4. If not found or invalid, create new workspace:
   - Test Daytona connection first
   - Create workspace with defaults:
     - Image: `node:18-bullseye`
     - Env: `{ EXPO_NO_TELEMETRY: "1" }`
     - Name: `aiapp-{projectId}-{timestamp}`
5. Save workspace ID to memory
6. Return workspace ID

**Error Handling:**
- Connection failures: Clear error message with troubleshooting steps
- Auth failures: Helpful message to check `DAYTONA_API_KEY`
- Memory failures: Logged but don't prevent workspace creation

### Integration Points

#### 1. **Agent Start** (`planAndExecute()`)
```typescript
// At start of planAndExecute()
try {
  projectWorkspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
} catch (err) {
  // Log warning but don't fail - Daytona is optional
  logWarn("DaytonaWorkspaceOptional", ...);
}
```

#### 2. **Tool Execution** (`executeTool()`)
```typescript
case "daytona_run_command": {
  let workspaceId = args.workspaceId;
  if (!workspaceId) {
    workspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
  }
  // Use workspaceId...
}
```

## Configuration

### Environment Variables

Required in `.env`:

```bash
# Daytona API Key (required)
DAYTONA_API_KEY=your_api_key_here
# or
DAYTONA_TOKEN=your_api_key_here

# Daytona Base URL (optional, defaults to https://api.daytona.dev)
DAYTONA_BASE_URL=https://api.daytona.dev
# or
DAYTONA_URL=https://api.daytona.dev
```

### Default Workspace Settings

- **Image:** `node:18-bullseye`
- **Environment:** `{ EXPO_NO_TELEMETRY: "1" }`
- **Name Pattern:** `aiapp-{projectId}-{timestamp}`
- **Private:** Default (not explicitly set)

## Error Messages

### Connection Failed
```
Unable to reach Daytona service. Please verify:
- DAYTONA_API_KEY (or DAYTONA_TOKEN) is set in .env
- DAYTONA_BASE_URL (or DAYTONA_URL) is correct (default: https://api.daytona.dev)
- The Daytona service is running and accessible
```

### Authentication Failed
```
Daytona authentication failed. Please check your DAYTONA_API_KEY in .env file.
```

### Workspace Creation Failed
```
Could not create Daytona workspace: {error message}
```

## Logging

All workspace operations are logged:

- **Info:** Workspace created, found, saved
- **Warn:** Workspace not found, verification failed, memory save failed
- **Error:** Creation failed, connection failed, auth failed

**Log Keys:**
- `DaytonaWorkspaceCreating` - Starting workspace creation
- `DaytonaWorkspaceCreated` - Workspace successfully created
- `DaytonaWorkspaceFound` - Existing workspace found and verified
- `DaytonaWorkspaceSaved` - Workspace ID saved to memory
- `DaytonaWorkspaceNotFound` - Existing workspace not found on server
- `DaytonaWorkspaceVerifyFailed` - Verification check failed
- `DaytonaWorkspaceCreateFailed` - Creation failed with error

## User Experience

### When Workspace is Created

Users see:
- **Normal chat:** "Creating an isolated environment for your app..."
- **Developer chat:** Full logs with workspace ID and status

### When Workspace Creation Fails

Users see:
- **Normal chat:** "⚠️ Note: Isolated environment is unavailable. Building with GitHub only."
- **Developer chat:** Full error details and troubleshooting steps

**Important:** Project continues even if Daytona fails - GitHub is still available for code storage.

## Tool Usage Examples

### Before (required workspaceId)
```typescript
daytona_run_command({ 
  command: "npm install", 
  workspaceId: "ws-123" // Had to provide
})
```

### After (auto workspace)
```typescript
daytona_run_command({ 
  command: "npm install" 
  // workspaceId auto-provided from project workspace
})
```

## Testing

To test workspace creation manually:

```bash
npx tsx -e "
import { ensureProjectWorkspace } from './agent/services/daytona';
ensureProjectWorkspace('test-user', 'test-project')
  .then(id => console.log('Workspace:', id))
  .catch(err => console.error('Error:', err.message));
"
```

## Troubleshooting

### Workspace Not Created

1. **Check environment variables:**
   ```bash
   echo $DAYTONA_API_KEY
   echo $DAYTONA_BASE_URL
   ```

2. **Test connection:**
   ```typescript
   import { testDaytonaConnection } from './agent/services/daytona';
   const canConnect = await testDaytonaConnection();
   console.log('Can connect:', canConnect);
   ```

3. **Check logs:**
   - Look for `DaytonaWorkspaceCreateFailed` errors
   - Check for authentication errors (401/403)
   - Check for connection errors (network/timeout)

### Workspace Created But Not Used

- Ensure `ensureProjectWorkspace()` is called at start of `planAndExecute()`
- Check that tool handlers call `ensureProjectWorkspace()` if `workspaceId` is missing
- Verify workspace ID is saved to memory correctly

### Memory Issues

- Memory save failures are logged but don't prevent workspace creation
- Workspace will be recreated on next use if not saved
- Check logs for `DaytonaWorkspaceMemorySaveFailed` warnings

## Future Enhancements

Potential improvements:
- **Workspace health checks** - Verify workspace is ready before use
- **Workspace cleanup** - Auto-delete old unused workspaces
- **Workspace sharing** - Share workspace across related projects
- **Custom images** - Per-project Docker image selection
- **Workspace status monitoring** - Track workspace state (creating, running, stopped)

