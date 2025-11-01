# Intent Routing Guide

## Overview

The chat system now automatically classifies user messages and routes them to the appropriate handler:

- **Code Edit Intent** → Claude Code Agent (with full tool access)
- **Question/ Chat Intent** → Standard Chat (generate-snack endpoint)

## Intent Classification

The system uses pattern matching to classify user intents:

### Code Edit Intent

Triggers when the message contains:
- Action verbs: `add`, `create`, `make`, `build`, `generate`, `implement`, `write`, `update`, `modify`, `change`, `edit`, `fix`, `remove`, `delete`, `refactor`, `improve`, `enhance`, `optimize`
- Code-related terms: `component`, `function`, `feature`, `page`, `screen`, `button`, `form`, `api`, `endpoint`, `route`, `service`, `module`, `file`, `code`
- Common requests: `add`, `enable`, `disable`, `show`, `hide`, `style`, `color`, `layout`, `design`, `ui`, `ux`
- Error-related: `fix`, `error`, `bug`, `issue`, `problem`, `broken`, `not working`, `doesn't work`, `failing`
- Deployment: `deploy`, `deployment`, `environment`, `test`, `staging`, `production`, `build`, `run`, `execute`
- Configuration: `configure`, `setup`, `install`, `initialize`, `config`, `settings`

**Examples:**
- "Add dark mode"
- "Fix the login button error"
- "Deploy this to test environment"
- "Update the header component"

### Question Intent

Triggers when the message contains:
- Question words: `why`, `what`, `how`, `when`, `where`, `which`, `who`, `explain`, `describe`, `tell me`, `can you`, `should i`, `is there`
- Question mark: `?`

**Examples:**
- "Why isn't my Stripe checkout working?"
- "How do I use this component?"
- "What does this function do?"

### Chat Intent

Triggers when the message contains only:
- Greetings: `hi`, `hello`, `hey`
- Politeness: `thanks`, `thank you`, `please`
- Simple responses: `yes`, `no`, `ok`, `okay`, `sure`, `good`, `great`, `cool`, `awesome`

**Examples:**
- "Hi"
- "Thanks!"
- "Okay"

## Implementation

### Intent Classifier

Located in `lovable-ui/utils/intent-classifier.ts`:

```typescript
export function classifyIntent(message: string): Intent

// Returns: "code_edit" | "question" | "chat"
```

### Routing Logic

In `lovable-ui/app/generate/page.tsx`, `handleSendMessage`:

```typescript
const intent = classifyIntent(userMessage);

if (intent === "code_edit") {
  // Route to Claude Code Agent
  await callAgentAPI(userMessage);
} else {
  // Route to standard chat
  await generateWebsite(userMessage);
}
```

## Context Management

### User/Project Context

The system stores and manages:
- **userId**: User identifier (default: "default-user")
- **projectId**: Project identifier (default: "default-project")
- **workspaceId**: Optional Daytona workspace ID

These are:
- Loaded from `localStorage` on page load
- Derived from `snackId` if not set
- Passed to the agent API for context isolation

### Context Flow

1. User sends message
2. Intent is classified
3. If `code_edit`, context (userId, projectId, workspaceId) is attached
4. Agent API receives full context
5. Agent executes with proper isolation

## API Endpoints

### Claude Code Agent API

**Endpoint:** `/api/generate-agent`

**Request:**
```json
{
  "prompt": "Add dark mode",
  "userId": "user-123",
  "projectId": "project-456",
  "workspaceId": "ws-789"
}
```

**Response:** Server-Sent Events stream with:
- `status_update` - Real-time progress updates
- `complete` - Final result with plan, actions, result, next steps

### Standard Chat API

**Endpoint:** `/api/generate-snack` or `/api/update-snack`

**Request:**
```json
{
  "prompt": "How do I use this?",
  "conversationHistory": [...],
  "snackId": "snack-id"
}
```

**Response:** Server-Sent Events stream with:
- `progress` - Generation progress
- `complete` - Snack URL and QR code

## Examples

### Example 1: Code Edit Request

**User:** "Add dark mode to the app"

**Flow:**
1. Intent: `code_edit` (contains "add")
2. Routed to: `/api/generate-agent`
3. Context: `{ userId: "user-123", projectId: "project-456" }`
4. Agent: Executes with full tool access
5. UI: Shows real-time progress (planning → editing → committing → done)

### Example 2: Question

**User:** "Why isn't my Stripe checkout working?"

**Flow:**
1. Intent: `question` (contains "why" and "?")
2. Routed to: `/api/generate-snack`
3. Context: `{ conversationHistory: [...], snackId: "..." }`
4. Chat: Standard chat response
5. UI: Shows thinking... then response

### Example 3: Casual Chat

**User:** "Thanks!"

**Flow:**
1. Intent: `chat` (only contains "thanks")
2. Routed to: `/api/generate-snack`
3. Context: `{ conversationHistory: [...] }`
4. Chat: Friendly response
5. UI: Shows response

## Customization

### Adjusting Intent Patterns

Edit `lovable-ui/utils/intent-classifier.ts`:

```typescript
// Add new patterns
const CODE_EDIT_PATTERNS = [
  // ... existing patterns
  /\b(your-new-pattern)\b/i,
];
```

### Changing Default Behavior

In `lovable-ui/utils/intent-classifier.ts`, the default for ambiguous cases is `code_edit`:

```typescript
// Default to code_edit for ambiguous cases
return "code_edit";
```

Change this if you want a different default.

### Adding New Intents

1. Add intent type to `Intent` union type
2. Add classification patterns
3. Update routing logic in `handleSendMessage`
4. Add handler function (similar to `callAgentAPI`)

## Debugging

### View Intent Classification

Open browser console - intent classifications are logged:

```
[Intent Classification] "Add dark mode" → code_edit
```

### Check Context

Context values are stored in React state and can be viewed in React DevTools:
- `userId`
- `projectId`
- `workspaceId`

### Test Intent Classification

You can test the classifier directly:

```typescript
import { classifyIntent } from "@/utils/intent-classifier";

console.log(classifyIntent("Add dark mode")); // "code_edit"
console.log(classifyIntent("Why is this broken?")); // "question"
console.log(classifyIntent("Thanks!")); // "chat"
```

## Benefits

1. **Automatic Routing**: Users don't need to specify which system to use
2. **Context Awareness**: Code edits automatically get full project context
3. **Efficient**: Questions and chat use simpler handlers
4. **Transparent**: Intent classification is logged for debugging
5. **Extensible**: Easy to add new intents or patterns

## Future Enhancements

- Machine learning-based intent classification
- User preference learning (remember user's intent patterns)
- Intent confidence scores
- Manual intent override (let users specify intent)
- Multi-intent detection (e.g., "fix bug and add tests")

