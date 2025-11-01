# Response Formatting Guide

## Overview

The response formatter transforms technical agent results into user-friendly messages for the **normal chat interface**. It hides sensitive/technical details and presents outcomes in natural, friendly language.

## Features

### 1. **Technical Detail Sanitization**

Automatically removes or replaces:
- **File paths**: `/path/to/file.ts` → `[file]`
- **Code blocks**: `` `code` `` → `[code]`
- **JSON structures**: `{ "key": "value" }` → `[data]`
- **URLs**: `https://example.com` → `[link]`
- **Repository identifiers**: `github.com/user/repo` → `[repository]`
- **System paths**: `/usr/bin`, `/var/log` → `[system path]`
- **UUIDs and hashes**: `550e8400-e29b-41d4-a716-446655440000` → `[id]`

### 2. **Friendly Action Summaries**

Converts technical tool calls into natural language:

**Before:**
```
github_commit_changes({path: "src/App.tsx", content: "...", message: "Add feature", branch: "main"})
```

**After:**
```
I saved changes to your code.
```

### 3. **Chat Type Support**

- **Normal Chat**: Friendly, simplified messages without technical details
- **Developer Chat**: Raw data with full technical information

## Usage

### In API Routes

```typescript
import { formatUserResponse, formatErrorResponse, ResponseContext } from "@/utils/response-formatter";

const context: ResponseContext = {
  userId: "user-123",
  projectId: "project-456",
  userPrompt: "Add dark mode",
  chatType: "normal", // or "developer"
};

// Format agent result
const formattedMessage = formatUserResponse(agentResult, context);

// Format errors
const friendlyError = formatErrorResponse(error, context);
```

### Example Responses

**Normal Chat:**
```
I've completed your request successfully! I made the changes and saved them. Everything looks good!

Next steps: You can now test the new feature.
```

**Developer Chat:**
```
**Plan:**
Analyze current codebase structure and identify where dark mode should be implemented.

**Actions:**
1. github_read_file({path: "src/App.tsx"})
2. github_commit_changes({path: "src/App.tsx", ...})

**Result:**
Successfully added dark mode toggle to App.tsx. The component now supports theme switching.

**Next:**
Consider adding theme persistence using localStorage.
```

## Implementation Details

### Response Formatter Functions

#### `formatUserResponse(agentResult, context?)`

Main function that formats agent results:

- **Input**: `AgentResult` with plan, actions, result, next
- **Output**: User-friendly message string
- **Behavior**: 
  - Normal chat: Friendly summary with sanitized details
  - Developer chat: Raw structured output

#### `formatErrorResponse(error, context?)`

Formats error messages:

- **Input**: Error object or string
- **Output**: User-friendly error message
- **Behavior**:
  - Maps technical errors to friendly messages
  - Developer chat shows raw error details

#### `formatStatusUpdate(stage, toolName?)`

Formats real-time status updates:

- **Input**: Stage name and optional tool name
- **Output**: Friendly progress message
- **Examples**:
  - `"planning"` → `"I'm planning the best approach..."`
  - `"editing"` → `"I'm making the changes..."`
  - `"committing"` → `"I'm saving the changes..."`

### Sanitization Rules

The formatter applies these rules in order:

1. **File Paths**: Removed entirely
2. **Code Blocks**: Replaced with `[code snippet]`
3. **JSON/Data Structures**: Replaced with `[data]`
4. **URLs**: Replaced with `[link]`
5. **Repository Identifiers**: Replaced with `[repository]`
6. **System Paths**: Replaced with `[system path]`
7. **UUIDs/Hashes**: Replaced with `[id]` or `[hash]`

### Action Summarization

The formatter converts tool actions into friendly summaries:

- **Single Action**: `"I read the file."`
- **Multiple Actions**: `"I read the file, checked the code, and saved the changes."`
- **Many Actions**: `"I completed 5 tasks, including reading files and saving changes, and more."`

## Customization

### Adding New Sanitization Rules

Edit `lovable-ui/utils/response-formatter.ts`:

```typescript
function sanitizeTechnicalDetails(text: string): string {
  let sanitized = text;
  
  // Add your custom rule
  sanitized = sanitized.replace(/your-pattern/g, "[replacement]");
  
  return sanitized;
}
```

### Customizing Friendly Messages

Edit the stage messages:

```typescript
const stageMessages: Record<string, string> = {
  planning: "Your custom message...",
  // ...
};
```

### Adjusting Action Summaries

Modify the `simplifyActionName` function:

```typescript
function simplifyActionName(action: string): string {
  // Add custom tool name mappings
  simplified = simplified.replace(/your_tool\(/gi, "Your friendly description");
  // ...
}
```

## Integration Points

### API Route (`/api/generate-agent`)

The formatter is integrated at these points:

1. **Status Updates**: `emitEvent` formats status messages
2. **Final Result**: `formatUserResponse` formats the complete result
3. **Errors**: `formatErrorResponse` formats error messages

### Frontend (`/app/generate/page.tsx`)

The frontend receives formatted messages via Server-Sent Events:

```typescript
// Normal chat receives formatted messages
if (message.type === "complete") {
  const userFriendlyMessage = message.result; // Already formatted
  setMessages([...prev, { type: "final_summary", message: userFriendlyMessage }]);
}
```

## Examples

### Example 1: Code Edit Request

**User:** "Add dark mode"

**Agent Result:**
```json
{
  "plan": "Analyze App.tsx and add theme context",
  "actions": ["github_read_file({path: 'src/App.tsx'})", "github_commit_changes({...})"],
  "result": "Successfully added ThemeContext to App.tsx at /project/src/App.tsx",
  "next": "Test theme switching"
}
```

**Normal Chat Output:**
```
I've completed your request successfully! I read the file, made the changes, and saved them. Everything looks good!

Next steps: You can now test the new feature.
```

### Example 2: Error Handling

**Error:** `Validation failed: path is required`

**Normal Chat Output:**
```
I couldn't complete your request because some information was missing. Could you provide more details?
```

**Developer Chat Output:**
```
Error: Validation failed: path is required
Stack: ...
```

## Benefits

1. **User-Friendly**: Non-technical users see clear, understandable messages
2. **Security**: Sensitive paths and system details are hidden
3. **Consistency**: All responses follow the same friendly format
4. **Flexibility**: Developer mode still shows full technical details
5. **Maintainability**: Centralized formatting logic

## Future Enhancements

- Machine learning-based summarization
- User preference learning (customize tone per user)
- Multi-language support
- Rich formatting (markdown, links, etc.)
- Response templates for common scenarios

