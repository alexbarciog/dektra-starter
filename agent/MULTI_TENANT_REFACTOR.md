# Multi-Tenant Memory Isolation Refactoring

This document summarizes the refactoring to add userId and projectId isolation to the memory layer.

## ✅ Completed Changes

### 1. Memory Service (`agent/services/memory.ts`)

**Updated Interface:**
All memory functions now require `userId` and `projectId` for complete isolation:

```typescript
// Before
async function memoryGet(key: string)
async function memorySet(key: string, value: any)
async function memoryAppend(projectId: string, entry: any)

// After
async function memoryGet(userId: string, projectId: string, key: string)
async function memorySet(userId: string, projectId: string, key: string, value: any)
async function memoryAppend(userId: string, projectId: string, entry: any)
async function memoryList(userId: string, projectId: string): Promise<string[]>
```

**Key Changes:**
- Internal storage uses scoped keys: `${userId}:${projectId}:${key}`
- Complete isolation between users and projects
- `memoryList()` added to list all keys for a user/project
- `memoryClear(userId, projectId)` clears specific user/project
- `memoryClearAll()` clears everything (for testing)

**Storage Structure:**
```
Store: Map<string, MemoryEntry>
  Key format: "userId:projectId:key"
  Example: "user-123:proj-abc:preferences.language"

Project History: Map<string, ProjectEntry[]>
  Key format: "userId:projectId:history"
  Example: "user-123:proj-abc:history"
```

### 2. Agent Configuration (`agent/agent.ts`)

**Updated AgentConfig:**
```typescript
export type AgentConfig = {
  model?: string;
  maxTokens?: number;
  promptsDir?: string;
  userId: string;        // ✅ Required: User identifier for isolation
  projectId: string;     // ✅ Required: Project identifier for isolation
  onIteration?: (iteration: number, claudeText?: string, toolCalls?: string[]) => void;
};
```

**Automatic Isolation:**
- `executeTool()` automatically injects `userId` and `projectId` for memory operations
- Claude doesn't need to pass userId/projectId - it's handled transparently
- All memory operations are automatically scoped to the current user/project

**Updated Memory Tool Schemas:**
- `memory_get` - No changes (userId/projectId injected automatically)
- `memory_set` - No changes (userId/projectId injected automatically)
- `memory_list` - **NEW**: Lists all keys for current user/project

### 3. CLI Runner (`agent/index.ts`)

**Updated Interface:**
```typescript
// Before
runAgentCycle({ userMessage, projectId?, workspaceId? })

// After
runAgentCycle({ userMessage, userId, projectId, workspaceId? })
```

**CLI Usage:**
```bash
# Before
npx tsx agent/index.ts "prompt" projectId workspaceId

# After
npx tsx agent/index.ts "prompt" userId projectId [workspaceId]
```

## 🔐 Isolation Guarantees

### Complete User Isolation
- User A's memory is never accessible to User B
- Different users can have same projectId without conflicts
- Keys are scoped: `userId:projectId:key`

### Complete Project Isolation
- Project X's memory is never accessible to Project Y
- Same user can have multiple projects with isolated memory
- Project history is scoped: `userId:projectId:history`

### Example Isolation
```typescript
// User A, Project X
await memorySet("user-a", "project-x", "theme", "dark");

// User A, Project Y (different project, same user)
await memorySet("user-a", "project-y", "theme", "light");

// User B, Project X (different user, same project name)
await memorySet("user-b", "project-x", "theme", "blue");

// All three memories are completely isolated
```

## 📋 Migration Guide

### For Existing Code

If you have existing code using the old memory interface:

**Before:**
```typescript
await memoryGet("project.my-app.context");
await memorySet("project.my-app.context", data);
await memoryAppend("my-app", entry);
```

**After:**
```typescript
const userId = "user-123";
const projectId = "my-app";

await memoryGet(userId, projectId, "context");
await memorySet(userId, projectId, "context", data);
await memoryAppend(userId, projectId, entry);
```

### For New Code

Always use `userId` and `projectId`:
```typescript
const config: AgentConfig = {
  userId: "user-123",        // Required
  projectId: "my-project",  // Required
  model: "claude-sonnet-4-20250514",
};

await planAndExecute("Add feature X", config);
```

## 🧪 Testing

### Test Isolation
```typescript
// Set memory for user A, project X
await memorySet("user-a", "project-x", "key", "value-a-x");

// Set memory for user A, project Y
await memorySet("user-a", "project-y", "key", "value-a-y");

// Set memory for user B, project X
await memorySet("user-b", "project-x", "key", "value-b-x");

// Verify isolation
const valA_X = await memoryGet("user-a", "project-x", "key"); // "value-a-x"
const valA_Y = await memoryGet("user-a", "project-y", "key"); // "value-a-y"
const valB_X = await memoryGet("user-b", "project-x", "key"); // "value-b-x"

// Verify no cross-contamination
const shouldBeUndefined = await memoryGet("user-a", "project-x", "other-key"); // undefined
```

## 🔄 Memory Persistence

The save/load interfaces now preserve userId and projectId:

```typescript
// Save (includes userId/projectId in snapshot)
const snapshot = await memorySave();

// Snapshot structure:
{
  entries: [
    { userId: "user-123", projectId: "proj-abc", key: "prefs", entry: {...} }
  ],
  projectEntries: [
    { userId: "user-123", projectId: "proj-abc", entries: [...] }
  ]
}

// Load (restores proper isolation)
await memoryLoad(snapshot);
```

## ✅ Benefits

1. **Security**: Complete isolation between users
2. **Organization**: Clear separation between projects
3. **Scalability**: Ready for multi-user deployments
4. **Privacy**: No data leakage between users/projects
5. **Flexibility**: Same user can have multiple projects with different contexts

## 📝 Notes

- `userId` and `projectId` are **required** in `AgentConfig`
- Memory operations automatically scope to userId/projectId
- Claude tool calls don't need to pass userId/projectId (handled automatically)
- `memory_list` tool is available for Claude to list all keys in current context
- Backward compatibility is **not maintained** - this is a breaking change requiring updates

