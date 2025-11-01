# Real-Time Event System Guide

## Overview

The Claude Code Agent now supports real-time event emission, allowing the chat UI to display live progress updates as Claude performs internal actions (planning → searching → editing → committing → running → done).

## Architecture

### Event Flow

1. **Agent Execution** (`agent/agent.ts`)
   - Emits events during tool calls and reasoning
   - Events are passed via `emitEvent` callback in `AgentConfig`

2. **API Route** (`lovable-ui/app/api/generate-agent/route.ts`)
   - Receives events from agent
   - Streams events to client via Server-Sent Events (SSE)

3. **Chat UI** (`lovable-ui/app/generate/page.tsx`)
   - Receives and displays events in real-time
   - Shows colored status updates with stages, icons, and tool information

## Event Types

### Status Update Events

Events emitted during agent execution:

- **`status_update`**: General progress updates with stage information
- **`tool_start`**: When a tool begins execution
- **`tool_complete`**: When a tool finishes successfully
- **`reasoning`**: Claude's reasoning/planning text
- **`complete`**: Final completion message

### Stages

Events include a `stage` field indicating the current phase:

- `planning` - Claude is planning the approach (purple)
- `searching` - Searching for information (blue)
- `reading` - Reading codebase files (green)
- `editing` - Editing code (yellow)
- `committing` - Committing changes to GitHub (indigo)
- `testing` - Running tests (pink)
- `running` - Executing commands in Daytona (gray)
- `done` - Task complete (emerald)

## Implementation Details

### Event Emission (`agent/utils/events.ts`)

```typescript
export type AgentEvent = {
  type: "status_update" | "tool_start" | "tool_complete" | "reasoning";
  stage?: AgentEventStage;
  message: string;
  toolName?: string;
  toolArgs?: unknown;
  toolResult?: unknown;
  reasoning?: string;
  timestamp?: string;
};

export type AgentEventEmitter = (event: AgentEvent) => void | Promise<void>;
```

### Agent Integration (`agent/agent.ts`)

Events are emitted at key points:

1. **Planning Start**: When `planAndExecute` begins
2. **Context Load**: When loading previous context from memory
3. **Tool Start**: Before each tool execution
4. **Tool Complete**: After successful tool execution
5. **Tool Error**: When a tool fails
6. **Reasoning**: When Claude's plan is extracted
7. **Completion**: When the task is done

### API Route (`lovable-ui/app/api/generate-agent/route.ts`)

The API route creates an event emitter that streams events to the client:

```typescript
const emitEvent = async (event: AgentEvent) => {
  await writer.write(
    encoder.encode(`data: ${JSON.stringify({
      type: "status_update",
      stage: event.stage,
      message: event.message,
      toolName: event.toolName,
      reasoning: event.reasoning,
      timestamp: event.timestamp,
    })}\n\n`)
  );
};
```

### UI Display (`lovable-ui/app/generate/page.tsx`)

The UI renders events with:

- **Stage-based colors**: Each stage has its own color scheme
- **Icons**: Emoji icons for each stage
- **Spinners**: Animated spinners for in-progress stages
- **Tool names**: Displays which tool is being used
- **Reasoning text**: Shows Claude's reasoning when available

## Usage

### Using the Agent with Events

```typescript
import { planAndExecute, AgentConfig } from "../../../../agent";
import { AgentEvent } from "../../../../agent/utils/events";

const emitEvent = async (event: AgentEvent) => {
  // Stream event to client, log to console, etc.
  console.log(`[Event] ${event.stage}: ${event.message}`);
};

const config: AgentConfig = {
  userId: "user-123",
  projectId: "project-456",
  model: "claude-sonnet-4-20250514",
  maxTokens: 4096,
  emitEvent, // Pass event emitter
};

const result = await planAndExecute("Your task here", config);
```

### API Endpoint

POST `/api/generate-agent`

Request body:
```json
{
  "prompt": "Your task description",
  "userId": "user-123",
  "projectId": "project-456"
}
```

Response: Server-Sent Events stream with `status_update` messages.

### Frontend Integration

The chat UI automatically handles `status_update` messages when using the `/api/generate-agent` endpoint. Events are displayed as colored status cards with stage information.

## Event Examples

### Planning Event
```json
{
  "type": "status_update",
  "stage": "planning",
  "message": "🧠 Planning approach and steps...",
  "timestamp": "2024-01-01T12:00:00Z"
}
```

### Tool Start Event
```json
{
  "type": "status_update",
  "stage": "searching",
  "message": "🔍 Searching for best app architecture patterns...",
  "toolName": "search_web",
  "timestamp": "2024-01-01T12:00:01Z"
}
```

### Tool Complete Event
```json
{
  "type": "status_update",
  "stage": "searching",
  "message": "✓ Search Web completed",
  "toolName": "search_web",
  "timestamp": "2024-01-01T12:00:05Z"
}
```

### Completion Event
```json
{
  "type": "status_update",
  "stage": "done",
  "message": "✅ Task complete",
  "timestamp": "2024-01-01T12:05:00Z"
}
```

## Customization

### Adding New Stages

1. Add stage to `AgentEventStage` in `agent/utils/events.ts`
2. Add stage colors to `stageColors` in `lovable-ui/app/generate/page.tsx`
3. Update `getStageForTool()` in `agent/agent.ts` if needed

### Custom Event Handlers

You can create custom event handlers for different purposes:

```typescript
// Logging handler
const logEvents = (event: AgentEvent) => {
  logger.info(`[${event.stage}] ${event.message}`);
};

// Analytics handler
const trackEvents = (event: AgentEvent) => {
  analytics.track('agent_event', {
    stage: event.stage,
    toolName: event.toolName,
  });
};

// Combined handler
const emitEvent = async (event: AgentEvent) => {
  await Promise.all([
    logEvents(event),
    trackEvents(event),
    streamToClient(event),
  ]);
};
```

## Benefits

1. **Transparency**: Users see exactly what Claude is doing
2. **Feedback**: Real-time progress updates reduce perceived wait time
3. **Debugging**: Easier to understand agent behavior and troubleshoot issues
4. **Trust**: Users can see the agent working systematically through tasks

## Future Enhancements

- Progress percentages for long-running tasks
- Estimated time remaining
- Ability to cancel/abort operations
- More detailed tool argument/results display (in dev mode)
- Event history playback
- Export event logs for analysis

