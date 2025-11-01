# How to Add New Tools to Claude Code Agent

This guide explains how to easily extend the agent with new tools while maintaining type safety, validation, and consistent error handling.

## Quick Start

To add a new tool, you need to:
1. **Define the tool schema** in `agent.ts` (`getTools()`)
2. **Implement the tool handler** in `executeTool()` switch statement
3. **Optionally create a service module** if it's complex

## Step-by-Step Example

### Example: Adding a `file_read` tool

#### Step 1: Add Tool Schema

In `agent/agent.ts`, add to the `getTools()` array:

```typescript
{
  name: "file_read",
  description: "Read a local file from the filesystem",
  input_schema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path to read" },
    },
    required: ["path"],
  },
}
```

**Schema Properties:**
- `name`: Tool identifier (must be unique, snake_case)
- `description`: Human-readable description for Claude
- `input_schema`: JSON Schema defining accepted parameters
  - `properties`: Object with field definitions
  - `required`: Array of required field names
  - Supported types: `"string"`, `"number"`, `"boolean"`, `"object"`

#### Step 2: Implement Tool Handler

In `agent/agent.ts`, add to the `executeTool()` switch statement:

```typescript
case "file_read":
  const content = await fs.promises.readFile(args.path, "utf8");
  result = { content };
  break;
```

**Important:**
- Arguments are automatically validated against the schema
- Use `args.fieldName` to access validated parameters
- Wrap in try/catch or let `withErrorHandling` catch errors
- Return a serializable object (will be JSON.stringified)

#### Step 3: Add Service Function (if complex)

For complex tools, create a service function in `agent/services/`:

```typescript
// agent/services/filesystem.ts
import { withErrorHandling } from "../utils/errors";
import { logger } from "../utils/logger";

export async function readFile(path: string): Promise<string> {
  return withErrorHandling("filesystem", "readFile", async () => {
    logger.debug(`Reading file: ${path}`);
    const content = await fs.promises.readFile(path, "utf8");
    return content;
  });
}
```

Then import and use it:

```typescript
import { readFile } from "./services/filesystem";

case "file_read":
  result = { content: await readFile(args.path) };
  break;
```

## Validation

Tools are **automatically validated** using the schema:
- Missing required fields → Validation error
- Wrong types → Validation error
- Invalid enum values → Validation error

Validation happens before execution, so invalid calls never reach your handler.

## Error Handling

All service functions should use `withErrorHandling()`:

```typescript
import { withErrorHandling, ServiceError } from "../utils/errors";

export async function myToolFunction(params: MyParams): Promise<MyResult> {
  return withErrorHandling("myService", "myToolFunction", async () => {
    // Your implementation
    if (somethingWrong) {
      throw new ServiceError("Clear error message", "myService", "myToolFunction");
    }
    return result;
  });
}
```

This provides:
- Consistent error formatting
- Service/operation context in errors
- Automatic error wrapping

## Logging

Use the logger for debug information:

```typescript
import { logger } from "../utils/logger";

export async function myToolFunction(params: MyParams): Promise<MyResult> {
  logger.debug(`Starting operation with ${params.field}`, { projectId: "xyz" });
  
  try {
    const result = await doWork();
    logger.debug(`Operation completed successfully`);
    return result;
  } catch (error) {
    logger.error("Operation failed", { projectId: "xyz" }, error);
    throw error;
  }
}
```

**Log Levels:**
- `DEBUG=1` enables debug logging
- `LOG_LEVEL=debug|info|warn|error` controls verbosity
- Tool requests/responses are automatically logged

## Memory Persistence

To use memory persistence, use the save/load interfaces:

```typescript
import { memorySave, memoryLoad, MemoryStoreSnapshot } from "./services/memory";

// Save memory state
const snapshot = await memorySave();
await fs.promises.writeFile("memory.json", JSON.stringify(snapshot, null, 2));

// Load memory state
const snapshot = JSON.parse(await fs.promises.readFile("memory.json", "utf8"));
await memoryLoad(snapshot);
```

## Complete Example: Adding a Database Tool

```typescript
// 1. Add schema to getTools()
{
  name: "db_query",
  description: "Execute a SQL query on the database",
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "SQL query to execute" },
      database: { type: "string", description: "Database name" },
    },
    required: ["query"],
  },
}

// 2. Create service (agent/services/database.ts)
import { withErrorHandling } from "../utils/errors";
import { logger } from "../utils/logger";

export async function dbQuery(query: string, database?: string): Promise<any[]> {
  return withErrorHandling("database", "query", async () => {
    logger.debug(`Executing query on ${database || "default"}`);
    // Implementation...
    return results;
  });
}

// 3. Add handler in executeTool()
import { dbQuery } from "./services/database";

case "db_query":
  result = { rows: await dbQuery(args.query, args.database) };
  break;
```

That's it! The tool is now available to Claude with:
- ✅ Type-safe validation
- ✅ Consistent error handling
- ✅ Debug logging
- ✅ Memory persistence support

## Best Practices

1. **Keep tools focused**: One tool = one operation
2. **Use services for complex logic**: Don't put everything in `executeTool()`
3. **Validate early**: Let the schema catch bad inputs
4. **Log operations**: Helps debugging and monitoring
5. **Handle errors gracefully**: Return error objects, don't throw from handlers
6. **Document well**: Clear descriptions help Claude use tools correctly

## Testing New Tools

Test your tool locally:

```bash
# Enable debug logging
DEBUG=1 LOG_LEVEL=debug npx tsx agent/index.ts "Use your new tool here"
```

You'll see:
- Tool request with arguments
- Validation results
- Tool execution
- Tool response with results

