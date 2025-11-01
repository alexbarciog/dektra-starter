import Anthropic from "@anthropic-ai/sdk";
import * as fs from "fs";
import * as path from "path";
import {
  githubReadFile,
  githubListFiles,
  githubCommitChanges,
  githubCommitMultipleChanges,
  githubCreateBranch,
  githubMergeBranch,
  resetOctokit,
} from "./services/github";
import {
  daytonaRunCommand,
  daytonaInstallDependency,
  daytonaRunTests,
  daytonaGetLogs,
  daytonaCreateWorkspace,
  daytonaDeleteWorkspace,
  daytonaPreviewWeb,
  ensureProjectWorkspace,
  resetDaytonaConfig,
  daytonaWriteFile,
  daytonaReadFile,
  daytonaExportAllFiles,
} from "./services/daytona";
import { memoryGet, memorySet, memoryAppend, memoryList } from "./services/memory";
import { searchWeb } from "./services/search";
import { createSnackPreview, createSnackPreviewFromFiles } from "./services/snack";
import { validateToolArgs, ToolSchema } from "./utils/validation";
import { logger } from "./utils/logger";
import { ServiceError, withErrorHandling } from "./utils/errors";
import { AgentEvent, AgentEventEmitter, AgentEventStage, createStageMessage, getActivityInfo } from "./utils/events";
import { logInfo, logError, logWarn, logDebug, LogLevel } from "./services/logs";
import {
  addTokenUsage,
  getTokenUsage,
  isTokenLimitExceeded,
  getRemainingTokens,
  getUsageStats,
  getMaxTokensPerSession,
} from "./utils/tokens";

/**
 * Claude Code Agent - Main orchestrator
 *
 * Purpose:
 * - Load system prompt and initialize Claude SDK
 * - Execute reasoning loop with tool calling
 * - Log interactions to memory
 * - Follow PLAN → ACTION → RESULT → NEXT format
 */

export type AgentConfig = {
  model?: string;
  maxTokens?: number;
  promptsDir?: string;
  userId: string; // Required: User identifier for isolation
  projectId: string; // Required: Project identifier for isolation
  onIteration?: (iteration: number, claudeText?: string, toolCalls?: string[]) => void;
  emitEvent?: AgentEventEmitter; // Optional: Emit events for real-time UI updates
};

type ToolResult = {
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

type AgentResult = {
  plan?: string;
  actions: string[];
  result: string;
  next?: string;
  stopReason?: "completed" | "preview_ready" | "no_progress" | "daytona_unreachable" | "max_iterations" | "error";
  iteration?: number;
  tokensUsed?: number;
  githubRepo?: string; // GitHub repository name if a repo was used/created
};

/**
 * Initialize the agent and its dependencies.
 * 
 * @param config - Agent configuration (userId and projectId are required)
 */
export function initAgent(config: AgentConfig) {
  const anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ServiceError(
      "ANTHROPIC_API_KEY environment variable is required",
      "agent",
      "initAgent"
    );
  }

  return { anthropic, config };
}

/**
 * Load system prompt from file.
 */
function loadSystemPrompt(promptsDir?: string, filename: string = "claude-autonomous-builder.txt"): string {
  // Try multiple possible paths
  let promptPath: string | null = null;
  
  if (promptsDir) {
    // Use explicit path if provided
    promptPath = path.join(promptsDir, filename);
    if (fs.existsSync(promptPath)) {
      return fs.readFileSync(promptPath, "utf8");
    }
  }
  
  // Try relative to __dirname (for when running from agent directory)
  const dirRelative = path.join(__dirname, "prompts");
  promptPath = path.join(dirRelative, filename);
  if (fs.existsSync(promptPath)) {
    return fs.readFileSync(promptPath, "utf8");
  }
  
  // Try relative to repo root (for Next.js builds)
  // __dirname in Next.js points to .next/server/app/api/... so we go up many levels
  const repoRoot = path.resolve(__dirname, "../../../../");
  promptPath = path.join(repoRoot, "agent", "prompts", filename);
  if (fs.existsSync(promptPath)) {
    return fs.readFileSync(promptPath, "utf8");
  }
  
  // Try another possible Next.js build path
  const altRepoRoot = path.resolve(__dirname, "../../../../../");
  promptPath = path.join(altRepoRoot, "agent", "prompts", filename);
  if (fs.existsSync(promptPath)) {
    return fs.readFileSync(promptPath, "utf8");
  }
  
  throw new Error(`System prompt not found. Tried:
- ${promptsDir ? path.join(promptsDir, filename) : "(not provided)"}
- ${path.join(dirRelative, filename)}
- ${path.join(repoRoot, "agent", "prompts", filename)}
- ${path.join(altRepoRoot, "agent", "prompts", filename)}`);
}

/**
 * Define tool schemas for Claude.
 */
function getTools() {
  return [
    {
      name: "github_read_file",
      description: "Read a file from the GitHub repository",
      input_schema: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path in repo" },
          branch: { type: "string", description: "Branch name (default: main)" },
        },
        required: ["path"],
      },
    },
    {
      name: "github_list_files",
      description: "List files and directories in a path",
      input_schema: {
        type: "object",
        properties: {
          dir: { type: "string", description: "Directory path" },
          branch: { type: "string", description: "Branch name (default: main)" },
        },
        required: ["dir"],
      },
    },
    {
      name: "github_commit_changes",
      description: "Commit a file change to GitHub",
      input_schema: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
          message: { type: "string" },
          branch: { type: "string", description: "Branch name (default: main)" },
        },
        required: ["path", "content", "message"],
      },
    },
    {
      name: "github_create_branch",
      description: "Create a new branch",
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          from: { type: "string", description: "Base branch (default: repo default)" },
        },
        required: ["name"],
      },
    },
    {
      name: "github_merge_branch",
      description: "Merge source branch into target",
      input_schema: {
        type: "object",
        properties: {
          source: { type: "string" },
          target: { type: "string" },
        },
        required: ["source", "target"],
      },
    },
    {
      name: "daytona_run_command",
      description: "Execute a command in Daytona workspace (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          command: { type: "string", description: "Command to execute" },
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: ["command"],
      },
    },
    {
      name: "daytona_install_dependency",
      description: "Install a dependency in Daytona workspace (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          package: { type: "string", description: "Package name to install" },
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: ["package"],
      },
    },
    {
      name: "daytona_run_tests",
      description: "Run test suite in Daytona workspace (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: [],
      },
    },
    {
      name: "daytona_get_logs",
      description: "Get logs from Daytona workspace (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: [],
      },
    },
    {
      name: "daytona_preview_web",
      description: "Start Expo web preview (React Native for Web) - launches app in browser for preview (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: [],
      },
    },
    {
      name: "daytona_write_file",
      description: "Write a file to the Daytona sandbox (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          filepath: { type: "string", description: "Path to the file (relative to workspace root)" },
          content: { type: "string", description: "File content to write" },
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: ["filepath", "content"],
      },
    },
    {
      name: "daytona_read_file",
      description: "Read a file from the Daytona sandbox (workspaceId is optional - will use project workspace if not provided)",
      input_schema: {
        type: "object",
        properties: {
          filepath: { type: "string", description: "Path to the file (relative to workspace root)" },
          workspaceId: { type: "string", description: "Optional workspace ID (will use project workspace if omitted)" },
        },
        required: ["filepath"],
      },
    },
    {
      name: "search_web",
      description: "Search the web for information",
      input_schema: {
        type: "object",
        properties: {
          query: { type: "string" },
          limit: { type: "number", description: "Max results (default: 5)" },
        },
        required: ["query"],
      },
    },
    {
      name: "snack_create_preview",
      description: "Create an Expo Snack preview link for instant web preview. Call this after generating code so users can preview immediately while Daytona builds native bundles.",
      input_schema: {
        type: "object",
        properties: {
          code: { type: "string", description: "The main App.tsx or App.js code content" },
          files: { type: "object", description: "Optional: Map of file paths to contents for multi-file previews" },
        },
        required: ["code"],
      },
    },
    {
      name: "memory_get",
      description: "Retrieve a value from memory",
      input_schema: {
        type: "object",
        properties: {
          key: { type: "string" },
        },
        required: ["key"],
      },
    },
    {
      name: "memory_set",
      description: "Store a value in memory (accepts plain text, numbers, objects, arrays, or JSON strings). For plain text, pass as string. For objects/arrays, pass as JSON string or native object.",
      input_schema: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { 
            description: "Value to store - can be plain text (string), number, boolean, object, array, or JSON string" 
          },
        },
        required: ["key", "value"],
      },
    },
    {
      name: "memory_list",
      description: "List all memory keys for the current user/project context",
      input_schema: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  ];
}

/**
 * Map tool names to event stages for UI display
 */
function getStageForTool(toolName: string): AgentEventStage {
  if (toolName.startsWith("search_")) return "searching";
  if (toolName.startsWith("github_read") || toolName.startsWith("github_list")) return "reading";
  if (toolName.startsWith("github_commit") || toolName.startsWith("github_create") || toolName.startsWith("github_merge")) return "committing";
  if (toolName.startsWith("daytona_preview_web")) return "running"; // Web preview
  if (toolName.startsWith("daytona_run_tests")) return "testing";
  if (toolName.startsWith("daytona_run") || toolName.startsWith("daytona_install")) return "running";
  if (toolName.startsWith("memory_")) return "planning"; // Memory is internal planning
  return "running";
}

/**
 * Execute a tool by name with validation and logging.
 * 
 * @param name - Tool name
 * @param args - Raw arguments from Claude
 * @param toolSchema - Schema for validation
 * @param userId - User identifier for memory isolation
 * @param projectId - Project identifier for memory isolation
 * @param context - Logging context
 * @param emitEvent - Optional event emitter for real-time UI updates
 */
/**
 * Sanitize and normalize tool input arguments
 */
function sanitizeToolInput(args: any, toolName: string): any {
  if (!args || typeof args !== "object") {
    return args;
  }

  const sanitized: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(args)) {
    // Skip undefined values
    if (value === undefined) {
      continue;
    }
    
    // Handle null values - convert to empty string or appropriate default
    if (value === null) {
      // For string fields, use empty string; for others, keep null or skip
      sanitized[key] = null;
      continue;
    }
    
    // Handle common type mismatches
    if (typeof value === "string") {
      // Trim whitespace from strings (unless it's content that should preserve whitespace)
      const shouldTrim = !["content", "output", "logs", "report", "message", "body", "value"].includes(key);
      sanitized[key] = shouldTrim ? value.trim() : value;
    } else {
      sanitized[key] = value;
    }
  }
  
  return sanitized;
}

/**
 * Validate and log tool input before execution
 */
async function validateAndLogToolInput(
  name: string,
  args: any,
  toolSchema: ToolSchema | undefined,
  userId: string,
  projectId: string,
  context?: { iteration: number; toolId: string; projectId: string }
): Promise<{ validated: boolean; args: any; error?: string }> {
  // Log raw input for debugging
  await logDebug("ToolInputRaw", {
    tool: name,
    inputType: typeof args,
    inputKeys: args && typeof args === "object" ? Object.keys(args) : [],
    inputPreview: args && typeof args === "object" 
      ? Object.fromEntries(
          Object.entries(args).map(([k, v]) => [
            k, 
            typeof v === "string" && v.length > 100 ? v.substring(0, 100) + "..." : v
          ])
        )
      : args
  }, { userId, projectId });

  // Sanitize input first
  let sanitizedArgs = sanitizeToolInput(args, name);
  
  // Validate against schema if provided
  if (toolSchema) {
    try {
      sanitizedArgs = validateToolArgs(toolSchema, sanitizedArgs);
      await logDebug("ToolInputValidated", { tool: name }, { userId, projectId });
      return { validated: true, args: sanitizedArgs };
    } catch (validationError: any) {
      await logError(
        "ToolValidationError",
        {
          tool: name,
          error: validationError.message,
          input: args,
          sanitizedInput: sanitizedArgs,
          schema: toolSchema,
        },
        { userId, projectId }
      );
      return { validated: false, args: sanitizedArgs, error: validationError.message };
    }
  }
  
  // No schema - just sanitize
  return { validated: true, args: sanitizedArgs };
}

async function executeTool(
  name: string,
  args: any,
  toolSchema: ToolSchema | undefined,
  userId: string,
  projectId: string,
  context?: { iteration: number; toolId: string; projectId: string },
  emitEvent?: AgentEventEmitter
): Promise<string> {
  const startTime = Date.now();
  
  // Log tool start with raw input
  await logInfo(
    "ToolStart",
    { name, input: args, toolId: context?.toolId },
    { userId, projectId }
  );

  return withErrorHandling("agent", "executeTool", async () => {
    // Validate and sanitize input
    const validationResult = await validateAndLogToolInput(
      name,
      args,
      toolSchema,
      userId,
      projectId,
      context
    );

    if (!validationResult.validated) {
      return JSON.stringify({ 
        error: `Validation failed: ${validationResult.error}`,
        tool: name,
        hint: "Please check the tool arguments match the expected schema"
      });
    }

    args = validationResult.args;
    logger.toolRequest(name, args, context);

    // Emit tool start event
    if (emitEvent) {
      const stage = getStageForTool(name);
      const toolDisplayName = name.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
      emitEvent({
        type: "tool_start",
        stage,
        message: createStageMessage(stage, `${toolDisplayName}...`),
        toolName: name,
        toolArgs: args,
        timestamp: new Date().toISOString(),
      });
      
      // Emit activity event for real-time activity feed
      const activityInfo = getActivityInfo(name, args);
      emitEvent({
        type: "activity",
        stage,
        message: activityInfo.message,
        toolName: name,
        toolArgs: args,
        activityIcon: activityInfo.icon,
        activityStatus: "in_progress",
        activityMessage: activityInfo.message,
        timestamp: new Date().toISOString(),
      });
    }

    let result: any;

    try {
      switch (name) {
        case "github_read_file":
          result = { content: await githubReadFile(args.path, args.branch, userId, projectId, emitEvent) };
          break;
        case "github_list_files":
          result = { files: await githubListFiles(args.dir, args.branch, userId, projectId, emitEvent) };
          break;
        case "github_commit_changes": {
          // Check if file exists to determine if it's create or edit
          let isCreate = false;
          try {
            await githubReadFile(args.path, args.branch, userId, projectId, emitEvent);
            isCreate = false; // File exists, so it's an edit
          } catch (err: any) {
            // Only treat as create if it's a 404 error (file not found)
            // Other errors might be permission issues, etc.
            if (err?.message?.includes("404") || err?.status === 404 || err?.message?.includes("not found")) {
              isCreate = true; // File doesn't exist, so it's a create
            }
            // If it's not a 404, assume it's an edit (safer default)
          }
          
          const commitResult = await githubCommitChanges({
            path: args.path,
            content: args.content,
            message: args.message,
            branch: args.branch,
            userId,
            projectId,
            emitEvent,
          });
          
          // Emit file action event
          if (emitEvent) {
            emitEvent({
              type: "file_action",
              fileAction: isCreate ? "create" : "edit",
              filePath: args.path,
              message: `${isCreate ? "Creating" : "Editing"} ${args.path}`,
              stage: "editing",
              timestamp: new Date().toISOString(),
            });
          }
          
          result = { url: commitResult.url };
          break;
        }
        case "github_create_branch":
          result = await githubCreateBranch(args.name, args.from, userId, projectId, emitEvent);
          break;
        case "github_merge_branch":
          result = await githubMergeBranch(args.source, args.target, userId, projectId, emitEvent);
          break;
        case "daytona_run_command": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId;
          if (!workspaceId) {
            workspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
          }
          const cmdResult = await daytonaRunCommand(args.command, workspaceId);
          result = { exitCode: cmdResult.exitCode, output: cmdResult.output };
          break;
        }
        case "daytona_install_dependency": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId;
          if (!workspaceId) {
            workspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
          }
          result = await daytonaInstallDependency(args.package, workspaceId);
          break;
        }
        case "daytona_run_tests": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId || await ensureProjectWorkspace(userId, projectId, emitEvent);
          result = await daytonaRunTests(workspaceId);
          break;
        }
        case "daytona_get_logs": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId || await ensureProjectWorkspace(userId, projectId, emitEvent);
          result = await daytonaGetLogs(workspaceId);
          break;
        }
        case "daytona_preview_web": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId || await ensureProjectWorkspace(userId, projectId, emitEvent);
          result = await daytonaPreviewWeb(workspaceId);
          break;
        }
        case "daytona_write_file": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId;
          if (!workspaceId) {
            workspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
          }
          const fileResult = await daytonaWriteFile(workspaceId, args.filepath, args.content);
          
          // Emit file action event
          if (emitEvent) {
            emitEvent({
              type: "file_action",
              fileAction: "create",
              filePath: args.filepath,
              message: `Creating ${args.filepath}`,
              stage: "editing",
              timestamp: new Date().toISOString(),
            });
          }
          
          result = { success: fileResult.success, message: fileResult.message };
          break;
        }
        case "daytona_read_file": {
          // Auto-ensure workspace if not provided
          let workspaceId = args.workspaceId;
          if (!workspaceId) {
            workspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
          }
          const fileResult = await daytonaReadFile(workspaceId, args.filepath);
          
          // Emit file action event
          if (emitEvent) {
            emitEvent({
              type: "file_action",
              fileAction: "view",
              filePath: args.filepath,
              message: `Reading ${args.filepath}`,
              stage: "reading",
              timestamp: new Date().toISOString(),
            });
          }
          
          result = { content: fileResult.content };
          break;
        }
        case "search_web":
          result = { results: await searchWeb(args.query, args.limit) };
          break;
        case "snack_create_preview": {
          // Create Snack preview for instant web preview
          if (args.files && typeof args.files === "object") {
            // Multi-file preview
            const snackUrl = await createSnackPreviewFromFiles(args.files, userId, projectId);
            result = { snackUrl: snackUrl || null, success: !!snackUrl };
          } else {
            // Single file preview (App.tsx or App.js)
            const snackUrl = await createSnackPreview(args.code, userId, projectId);
            result = { snackUrl: snackUrl || null, success: !!snackUrl };
          }
          
          // Emit friendly event if preview created
          if (result.snackUrl && emitEvent) {
            emitEvent({
              type: "status_update",
              stage: "running",
              message: `✅ Preview ready! You can view your app at: ${result.snackUrl}`,
              timestamp: new Date().toISOString(),
            });
          }
          break;
        }
        case "memory_get":
          // Automatically inject userId and projectId for isolation
          const value = await memoryGet(userId, projectId, args.key);
          result = { value: value ?? null };
          break;
        case "memory_set":
          // Automatically inject userId and projectId for isolation
          let valueToStore = args.value;
          
          // Only attempt JSON parsing if it's a string that looks like JSON
          if (typeof args.value === "string") {
            const trimmed = args.value.trim();
            // Check if it starts with JSON-like characters
            if (trimmed.length > 0 && (trimmed[0] === "{" || trimmed[0] === "[")) {
              try {
                valueToStore = JSON.parse(args.value);
              } catch (parseError: any) {
                // Not valid JSON, store as plain string
                await logWarn("MemorySetJSONParseFailed", {
                  key: args.key,
                  error: parseError.message,
                  valuePreview: args.value.substring(0, 100)
                }, { userId, projectId });
                // Keep original string value
                valueToStore = args.value;
              }
            }
            // If it doesn't start with { or [, it's plain text - store as-is
          }
          
          try {
            await memorySet(userId, projectId, args.key, valueToStore);
            result = { ok: true };
          } catch (err: any) {
            await logError("MemorySetFailed", {
              key: args.key,
              error: err.message,
              valueType: typeof valueToStore
            }, { userId, projectId });
            throw new Error(`Failed to store memory: ${err.message}`);
          }
          break;
        case "memory_list":
          // Automatically inject userId and projectId for isolation
          const keys = await memoryList(userId, projectId);
          result = { keys };
          break;
        default:
          throw new ServiceError(`Unknown tool: ${name}`, "agent", "executeTool");
      }

      const resultStr = JSON.stringify(result);
      logger.toolResponse(name, resultStr, context);
      
      // Log tool completion
      const durationMs = Date.now() - startTime;
      await logInfo(
        "ToolComplete",
        { name, durationMs, success: true, resultSize: resultStr.length },
        { userId, projectId }
      );
      
      // Emit tool complete event
      if (emitEvent) {
        const stage = getStageForTool(name);
        const toolDisplayName = name.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
        emitEvent({
          type: "tool_complete",
          stage,
          message: `✓ ${toolDisplayName} completed`,
          toolName: name,
          toolResult: result,
          timestamp: new Date().toISOString(),
        });
        
        // Emit activity complete event for real-time activity feed
        const activityInfo = getActivityInfo(name, args);
        emitEvent({
          type: "activity",
          stage,
          message: activityInfo.message,
          toolName: name,
          toolArgs: args,
          activityIcon: activityInfo.icon,
          activityStatus: "completed",
          activityMessage: activityInfo.message,
          timestamp: new Date().toISOString(),
        });
      }

      return resultStr;
    } catch (error: any) {
      logger.toolError(name, error instanceof Error ? error : new Error(String(error)), context);
      
      // Emit activity error event for real-time activity feed
      if (emitEvent) {
        const activityInfo = getActivityInfo(name, args);
        emitEvent({
          type: "activity",
          stage: getStageForTool(name),
          message: activityInfo.message,
          toolName: name,
          toolArgs: args,
          activityIcon: activityInfo.icon,
          activityStatus: "error",
          activityMessage: `${activityInfo.message} (failed: ${error.message?.substring(0, 50) || "unknown error"})`,
          timestamp: new Date().toISOString(),
        });
      }
      
      // Log tool failure
      const durationMs = Date.now() - startTime;
      await logError(
        "ToolFailure",
        { name, error: error.message, stack: error.stack, durationMs },
        { userId, projectId }
      );
      
      // Store error in memory for future context
      try {
        await memoryAppend(userId, projectId, {
          type: "error",
          message: error.message,
          tool: name,
          timestamp: new Date().toISOString(),
        });
      } catch (memoryError) {
        // Ignore memory errors - don't fail the tool execution
        await logWarn("MemoryAppendFailed", { error: memoryError }, { userId, projectId });
      }
      
      // Emit tool error event
      if (emitEvent) {
        // For GitHub repo creation, show friendly message
        if (error.message?.includes("Creating") || error.message?.includes("GitHub repo")) {
          emitEvent({
            type: "status_update",
            stage: getStageForTool(name),
            message: "Creating a new private GitHub repository for your app...",
            toolName: name,
            timestamp: new Date().toISOString(),
          });
        } else {
          emitEvent({
            type: "status_update",
            stage: getStageForTool(name),
            message: `❌ ${name} failed: ${error.message || String(error)}`,
            toolName: name,
            timestamp: new Date().toISOString(),
          });
        }
      }
      
      return JSON.stringify({
        error: error instanceof ServiceError ? error.message : `Tool execution failed: ${error.message || String(error)}`,
      });
    }
  });
}

/**
 * Plan and execute a user goal with tool calling loop.
 */
export async function planAndExecute(
  goal: string,
  config: AgentConfig
): Promise<AgentResult> {
  // Validate required config
  if (!config.userId || !config.projectId) {
    throw new ServiceError(
      "userId and projectId are required in AgentConfig",
      "agent",
      "planAndExecute"
    );
  }

  const { anthropic } = initAgent(config);
  const tools = getTools();
  const { userId, projectId, emitEvent } = config;

  // Reset cached instances at start to ensure fresh config
  // This ensures any token/config changes in .env are picked up immediately
  resetOctokit();
  resetDaytonaConfig();

  // Ensure Daytona workspace exists for this project
  // This creates the workspace automatically if it doesn't exist
  let projectWorkspaceId: string | undefined;
  try {
    projectWorkspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
    await logInfo("DaytonaWorkspaceReady", { workspaceId: projectWorkspaceId, projectId }, { userId, projectId });
  } catch (err: any) {
    // Log warning but don't fail - Daytona is optional, GitHub is required
    await logWarn("DaytonaWorkspaceOptional", {
      error: err.message,
      projectId,
      hint: "Daytona workspace creation failed, but project can still use GitHub for code storage"
    }, { userId, projectId });
    
    // Emit friendly warning if emitEvent is available
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "planning",
        message: "⚠️ Note: Isolated environment is unavailable. Building with GitHub only.",
        timestamp: new Date().toISOString(),
      });
    }
  }

  // Emit planning start event
  if (emitEvent) {
    emitEvent({
      type: "status_update",
      stage: "planning",
      message: createStageMessage("planning"),
      timestamp: new Date().toISOString(),
    });
  }

  // Detect if this is a new app build early (needed for token limit management)
  const isNewAppBuild = /(build|create|make|generate).*app/i.test(goal) || 
                        /(todo|mobile|react native|expo).*app/i.test(goal);

  // Check if repository has existing app files to determine which prompt to use
  let hasExistingApp = false;
  try {
    const existingFiles = await githubListFiles(".", "main", userId, projectId, undefined, true); // Use recursive listing
    // Check if repo has BOTH App.tsx/App.js AND actual implementation files (not just README + config)
    const hasAppFile = existingFiles.some(file => file.path === "App.js" || file.path === "App.tsx");
    const hasImplementation = existingFiles.some(file => 
      file.path.includes("src/screens/") || file.path.includes("src/components/") || file.path.includes("src/utils/")
    );
    
    // Only treat as existing app if we have BOTH the app entry AND implementation files
    hasExistingApp = hasAppFile && hasImplementation;
    
    if (hasAppFile && !hasImplementation && isNewAppBuild) {
      // Incomplete build detected - warn that we'll continue building
      await logWarn("IncompleteAppDetected", {
        hasAppFile: true,
        hasImplementation: false,
        willContinueBuilding: true
      }, { userId, projectId });
    }
  } catch (err: any) {
    // Repo doesn't exist or error checking - assume new app
    await logDebug("NoExistingRepoDetected", { error: err.message }, { userId, projectId });
  }

  // Load the appropriate system prompt based on context
  const promptFilename = hasExistingApp ? "claude-app-editor.txt" : "claude-autonomous-builder.txt";
  const systemPrompt = loadSystemPrompt(config.promptsDir, promptFilename);

  const messages: Anthropic.MessageParam[] = [];
  messages.push({ role: "user", content: goal });

  // Load context from memory (scoped to userId and projectId)
  const context = await memoryGet<string>(userId, projectId, "context");
  if (context) {
    messages.unshift({
      role: "user",
      content: `Context from previous interactions:\n${context}`,
    });
    
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "planning",
        message: "📚 Loaded context from previous interactions",
        timestamp: new Date().toISOString(),
      });
    }
  }

  const actions: string[] = [];
  // For new app builds, allow unlimited iterations. For edits, use env var or default 10
  const MAX_ITERATIONS = isNewAppBuild ? 999999 : parseInt(process.env.MAX_ITERATIONS || "10", 10);
  let maxIterations = MAX_ITERATIONS;
  let iteration = 0;
  let finalResult = "";
  let extractedPlan: string | undefined;
  let extractedNext: string | undefined;
  let stopReason: "completed" | "preview_ready" | "no_progress" | "daytona_unreachable" | "max_iterations" | "error" | undefined;
  
  // Progress tracking
  let consecutiveNoOps = 0;
  let lastToolName: string | null = null;
  let lastToolCount = 0;
  let totalTokens = 0;
  let useSummarizedContext = false;
  let lastError: string | null = null;
  let consecutiveErrors = 0;
  let committedFiles = new Set<string>(); // Track unique files committed to detect actual progress
  
  // Critical files that indicate completion
  const CRITICAL_FILES = ["App.js", "App.tsx", "app.json", "package.json", "AppEntry.js"];

  while (iteration < maxIterations) {
    iteration++;

    // Log iteration start
    await logDebug("ClaudeIteration", { 
      iteration, 
      maxIterations,
      messageCount: messages.length,
      consecutiveNoOps,
      tokensUsed: totalTokens,
      useSummarizedContext,
      lastTool: lastToolName,
      lastToolCount
    }, { userId, projectId });

    try {
      // Call Claude
      const response = await anthropic.messages.create({
        model: config.model || "claude-sonnet-4-20250514",
        max_tokens: config.maxTokens || 4096,
        system: systemPrompt,
        messages,
        tools,
      });
      
      // Track token usage from API response
      if (response.usage) {
        const inputTokens = response.usage.input_tokens || 0;
        const outputTokens = response.usage.output_tokens || 0;
        const iterationTokens = inputTokens + outputTokens;
        
        addTokenUsage(userId, projectId, iterationTokens);
        
        // Track total tokens for this run
        totalTokens += iterationTokens;
        
        const stats = getUsageStats(userId, projectId, isNewAppBuild);
        
        await logDebug("TokenUsage", {
          iteration,
          inputTokens,
          outputTokens,
          iterationTokens,
          runTotalTokens: totalTokens,
          sessionTotal: stats.tokensUsed,
          remaining: stats.tokensRemaining,
          percentageUsed: stats.percentageUsed.toFixed(1) + "%",
        }, { userId, projectId });
        
        // Token-aware behavior: switch to summarized context after 60% usage (every 5 iterations)
        if (iteration % 5 === 0) {
          const tokenLimit = getMaxTokensPerSession(userId, projectId, isNewAppBuild);
          const tokenUsage = getTokenUsage(userId, projectId);
          const usagePercentage = (tokenUsage / tokenLimit) * 100;
          
          if (usagePercentage > 60 && !useSummarizedContext) {
            useSummarizedContext = true;
            await logInfo("SwitchingToSummarizedContext", {
              iteration,
              tokenUsage,
              tokenLimit,
              usagePercentage: usagePercentage.toFixed(1) + "%"
            }, { userId, projectId });
            
            // Trim messages to keep only last user message and last plan summary
            if (messages.length > 2) {
              // Save messages we want to keep
              const originalCount = messages.length;
              const firstMsg = messages[0]; // Context message if exists
              const lastAssistantMsg = messages[messages.length - 2];
              const lastUserMsg = messages[messages.length - 1];
              
              // Clear all messages
              messages.length = 0;
              
              // Keep context message if exists (first message)
              const hasContext = firstMsg?.role === "user" && String(firstMsg.content).includes("Context from previous");
              if (hasContext) {
                messages.push(firstMsg);
              }
              
              // Add summarized message with plan
              if (extractedPlan) {
                messages.push({
                  role: "user",
                  content: `Previous context: ${extractedPlan.substring(0, 500)}... (summarized due to token usage)`
                });
              }
              
              // Keep last assistant and user messages
              messages.push(lastAssistantMsg);
              messages.push(lastUserMsg);
              
              await logInfo("MessagesSummarized", {
                originalCount,
                newCount: messages.length,
                iteration
              }, { userId, projectId });
            }
          }
        }
      }
      
      await logInfo("ClaudeResponse", { 
        iteration, 
        stopReason: response.stop_reason,
        contentBlocks: response.content.length,
        usage: response.usage ? {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        } : undefined,
      }, { userId, projectId });

    // Process response
    const toolResults: ToolResult[] = [];
    const toolCallNames: string[] = [];
    let hasText = false;
    let claudeTextContent = "";

    // First pass: collect all blocks and execute tools
    for (const block of response.content) {
      if (block.type === "text") {
        hasText = true;
        const text = block.text;
        claudeTextContent += text + "\n";

        // Extract PLAN/ACTION/RESULT/NEXT sections from text
        const planMatch = text.match(/PLAN:\s*([\s\S]*?)(?=\n(?:ACTION|RESULT|NEXT):|$)/i);
        if (planMatch && !extractedPlan) {
          extractedPlan = planMatch[1].trim();
        }

        const resultMatch = text.match(/RESULT:\s*([\s\S]*?)(?=\nNEXT:|$)/i);
        if (resultMatch) {
          finalResult = resultMatch[1].trim();
        }

        const nextMatch = text.match(/NEXT:\s*([\s\S]*?)$/i);
        if (nextMatch) {
          extractedNext = nextMatch[1].trim();
        }
      } else if (block.type === "tool_use") {
        const toolCall = `${block.name}(${JSON.stringify(block.input)})`;
        actions.push(toolCall);
        toolCallNames.push(block.name);
        
        // Find tool schema for validation
        const toolDef = tools.find((t) => t.name === block.name);
        const toolSchema = toolDef ? (toolDef.input_schema as ToolSchema) : undefined;
        
        // Execute tool with validation and logging
        const toolContext = {
          iteration,
          toolId: block.id,
          projectId,
        };
        
        const result = await executeTool(block.name, block.input, toolSchema, userId, projectId, toolContext, emitEvent);
        
        // Check for completion conditions
        if (block.name === "snack_create_preview") {
          try {
            const resultObj = JSON.parse(result);
            if (resultObj.success && resultObj.snackUrl) {
              stopReason = "preview_ready";
              await logInfo("PreviewReadyDetected", { 
                tool: block.name, 
                snackUrl: resultObj.snackUrl,
                iteration 
              }, { userId, projectId });
            }
          } catch {
            // Not JSON, ignore
          }
        }
        
        // Check for daytona_preview_web success
        if (block.name === "daytona_preview_web") {
          try {
            const resultObj = JSON.parse(result);
            if (resultObj.url) {
              stopReason = "preview_ready";
              await logInfo("DaytonaPreviewReadyDetected", { 
                tool: block.name, 
                previewUrl: resultObj.url,
                iteration 
              }, { userId, projectId });
            }
          } catch {
            // Check if result contains URL pattern
            if (typeof result === "string" && (result.includes("https://") || result.includes("preview"))) {
              stopReason = "preview_ready";
              await logInfo("DaytonaPreviewReadyDetectedString", { 
                tool: block.name, 
                resultPreview: result.substring(0, 200),
                iteration 
              }, { userId, projectId });
            }
          }
        }
        
        // Check if critical files were committed or written
        if (block.name === "github_commit_changes" || block.name === "daytona_write_file") {
          try {
            const path = block.input?.path || block.input?.filepath || "";
            if (CRITICAL_FILES.some(cf => path.includes(cf))) {
              await logInfo("CriticalFileCommitted", { 
                file: path, 
                iteration 
              }, { userId, projectId });
              // Set completion if we've committed critical files and have a result
              if (finalResult && !stopReason) {
                stopReason = "completed";
              }
            }
            // Track unique files committed/written for better progress detection
            if (path && !committedFiles.has(path)) {
              committedFiles.add(path);
            }
          } catch {
            // Ignore errors in checking
          }
        }
        
        // Track tool repetition for progress detection
        if (block.name === lastToolName) {
          lastToolCount++;
        } else {
          lastToolName = block.name;
          lastToolCount = 1;
        }
        
        // Detect Daytona errors
        if (block.name.startsWith("daytona_")) {
          try {
            const resultStr = String(result || "");
            if (resultStr.includes("404") || 
                resultStr.includes("Unexpected token '<'") || 
                resultStr.includes("Unable to reach") ||
                resultStr.includes("fetch failed")) {
              consecutiveErrors++;
              lastError = resultStr;
              if (consecutiveErrors >= 2) {
                stopReason = "daytona_unreachable";
                await logWarn("DaytonaUnreachableDetected", {
                  tool: block.name,
                  error: resultStr.substring(0, 200),
                  iteration,
                  consecutiveErrors
                }, { userId, projectId });
              }
            } else {
              consecutiveErrors = 0;
              lastError = null;
            }
          } catch {
            // Ignore parsing errors
          }
        }
        
        toolResults.push({
          tool_use_id: block.id,
          content: result,
          is_error: result.includes("Error:") || result.includes("error:")
        });
      }
    }
    
    // Track progress: if we've committed/written new files, that's progress (even if tool name repeats)
    // For new app builds, we expect many commits/writes of the same tool name
    const hasNewFiles = (toolCallNames.includes("github_commit_changes") || toolCallNames.includes("daytona_write_file")) && committedFiles.size > 0;
    const progressDetected = hasNewFiles || (toolCallNames.length > 0 && lastToolCount < 3);
    
    // Emit iteration-level log in the requested format: [DEBUG] Iteration {i}: {toolName}, progress={progressDetected}, tokensUsed={usedTokens}
    // Log after tools have been executed
    if (toolCallNames.length > 0) {
      await logDebug(`Iteration ${iteration}: ${toolCallNames.join(", ")}, progress=${progressDetected}, tokensUsed=${totalTokens}`, {}, { userId, projectId });
    } else {
      // No tools called this iteration
      await logDebug(`Iteration ${iteration}: no tools, progress=false, tokensUsed=${totalTokens}`, {}, { userId, projectId });
    }
    
    // Only count consecutive no-ops if:
    // 1. Same tool used 3+ times in a row AND no new files committed
    // 2. OR no tools called at all
    const trueNoProgress = lastToolCount >= 3 && !hasNewFiles;
    
    if (trueNoProgress) {
      consecutiveNoOps++;
      await logWarn("NoProgressDetected", {
        tool: lastToolName,
        count: lastToolCount,
        consecutiveNoOps,
        iteration,
        progressDetected: false
      }, { userId, projectId });
    } else if (toolCallNames.length > 0) {
      consecutiveNoOps = 0;
      // Progress detected - log it
      await logDebug("ProgressDetected", {
        iteration,
        tools: toolCallNames.join(", "),
        lastToolCount,
        committedFilesCount: committedFiles.size,
        consecutiveNoOps,
        progressDetected: true
      }, { userId, projectId });
    } else {
      consecutiveNoOps++;
    }

    // Add assistant message with all blocks from response (text + tool_use)
    // Use response.content directly to preserve the exact structure Claude expects
    if (response.content.length > 0) {
      messages.push({
        role: "assistant",
        content: response.content,
      });
    }
    
    // Log Claude reasoning if present
    if (claudeTextContent.trim()) {
      logger.claudeReasoning(claudeTextContent.trim(), { iteration, projectId });
      
      // Emit reasoning event for UI
      if (emitEvent && iteration === 1 && claudeTextContent.includes("PLAN:")) {
        const planText = claudeTextContent.match(/PLAN:\s*([\s\S]*?)(?=\n(?:ACTION|RESULT|NEXT):|$)/i)?.[1]?.trim();
        if (planText) {
          emitEvent({
            type: "reasoning",
            stage: "planning",
            message: "🧠 Claude's Plan",
            reasoning: planText.substring(0, 500) + (planText.length > 500 ? "..." : ""),
            timestamp: new Date().toISOString(),
          });
        }
      }
    }
    
    // Log iteration if callback provided (once per iteration)
    if (config.onIteration) {
      config.onIteration(
        iteration,
        claudeTextContent.trim() || undefined,
        toolCallNames.length > 0 ? toolCallNames : undefined
      );
    }

    // Add tool results to conversation
    if (toolResults.length > 0) {
      messages.push({
        role: "user",
        content: toolResults.map((tr) => ({
          type: "tool_result" as const,
          tool_use_id: tr.tool_use_id,
          content: tr.content,
          is_error: tr.is_error,
        })),
      });
    }

    // Log interaction to memory (scoped to userId and projectId)
    await memoryAppend(userId, projectId, {
      iteration,
      goal,
      actions: toolResults.length,
      stopReason: response.stop_reason,
      progressDetected: toolCallNames.length > 0 && lastToolCount < 3,
      tokensUsed: totalTokens
    });

    // Smart stop conditions
    if (stopReason === "preview_ready") {
      await logInfo("StoppingForPreviewReady", { iteration }, { userId, projectId });
      finalResult = finalResult || "I've successfully finished building your app and setting up the preview. You can open it in the preview link or continue improving it.";
      break;
    }
    
    if (stopReason === "completed") {
      await logInfo("StoppingForCompleted", { iteration }, { userId, projectId });
      finalResult = finalResult || "I've successfully finished building your app. You can now test it or continue improving it.";
      break;
    }
    
    if (stopReason === "daytona_unreachable") {
      await logInfo("StoppingForDaytonaUnreachable", { iteration, lastError: lastError?.substring(0, 200) }, { userId, projectId });
      finalResult = finalResult || "I've done as much as I can, but the isolated environment is unavailable. Your code has been saved to GitHub. Try again later or continue building with GitHub only.";
      break;
    }
    
    if (consecutiveNoOps >= 3) {
      stopReason = "no_progress";
      await logInfo("StoppingForNoProgress", { 
        iteration, 
        lastTool: lastToolName,
        toolCount: lastToolCount,
        consecutiveNoOps 
      }, { userId, projectId });
      finalResult = finalResult || "I've done as much as I can in this run — looks like we've hit a stable state. Try a smaller change or a new request.";
      break;
    }
    
    // Stop if no tool use and we have text (final response)
    if (response.stop_reason === "end_turn" && hasText && toolResults.length === 0) {
      stopReason = "completed";
      break;
    }
    
    // Check if we should extend iterations (if making progress and near limit)
    if (iteration === maxIterations && toolCallNames.length > 0 && lastToolCount < 2) {
      maxIterations += 5;
      await logInfo("ExtendingIterations", {
        oldMax: maxIterations - 5,
        newMax: maxIterations,
        reason: "clear_progress_detected"
      }, { userId, projectId });
    }
    
    // Safety: stop if too many iterations
    if (iteration >= maxIterations) {
      stopReason = "max_iterations";
      finalResult = finalResult || "I've reached the maximum iterations for this task. The work has been saved. You can continue with a follow-up request.";
      await logWarn("MaxIterationsReached", { iteration, maxIterations }, { userId, projectId });
      break;
    }
    
    } catch (error: any) {
      // Track consecutive errors
      const errorMsg = error.message || String(error);
      if (errorMsg === lastError) {
        consecutiveErrors++;
        if (consecutiveErrors >= 2) {
          stopReason = "error";
          await logError("ConsecutiveErrorsDetected", {
            iteration,
            error: errorMsg,
            consecutiveErrors
          }, { userId, projectId });
          finalResult = finalResult || "I encountered repeated errors and stopped to prevent infinite retries. Please check the error details and try again.";
          break;
        }
      } else {
        consecutiveErrors = 1;
        lastError = errorMsg;
      }
      
      // Log Claude API error
      await logError(
        "ClaudeAPIError",
        { iteration, error: errorMsg, stack: error.stack, consecutiveErrors },
        { userId, projectId }
      );
      
      // Store error in memory
      try {
        await memoryAppend(userId, projectId, {
          type: "error",
          message: errorMsg,
          source: "claude_api",
          timestamp: new Date().toISOString(),
        });
      } catch (memoryError) {
        await logWarn("MemoryAppendFailed", { error: memoryError }, { userId, projectId });
      }
      
      // Only break on API errors if we have consecutive errors
      if (consecutiveErrors >= 2) {
        break;
      }
      
      // For first error, continue but log it
      await logWarn("ContinuingAfterError", { iteration, error: errorMsg }, { userId, projectId });
    }
  }

  // Update context in memory (scoped to userId and projectId)
  await memorySet(userId, projectId, "context", JSON.stringify({ goal, result: finalResult }));

  // Check if this was a new app build and try to start Expo preview
  if (isNewAppBuild) {
    try {
      // Auto-export files from Daytona to GitHub first
      const workspaceId = await memoryGet<string>(userId, projectId, "daytonaWorkspaceId");
      if (workspaceId) {
        if (emitEvent) {
          emitEvent({
            type: "status_update",
            stage: "committing",
            message: "Exporting generated files to GitHub...",
            timestamp: new Date().toISOString(),
          });
        }
        
        try {
          await logInfo("AutoExportDaytonaToGitHub", {
            workspaceId,
            projectId
          }, { userId, projectId });
          
          // Export all files from Daytona
          const daytonaFiles = await daytonaExportAllFiles(workspaceId);
          
          if (Object.keys(daytonaFiles).length > 0) {
            // Batch commit all files to GitHub
            const filesArray = Object.entries(daytonaFiles).map(([path, content]) => ({
              path,
              content
            }));
            
            await githubCommitMultipleChanges({
              files: filesArray,
              message: "Auto-export: Complete app generated in Daytona",
              userId,
              projectId,
              emitEvent,
            });
            
            await logInfo("AutoExportDaytonaToGitHubComplete", {
              workspaceId,
              fileCount: filesArray.length,
              files: Object.keys(daytonaFiles)
            }, { userId, projectId });
          }
        } catch (exportErr: any) {
          await logWarn("AutoExportDaytonaToGitHubFailed", {
            workspaceId,
            error: exportErr.message
          }, { userId, projectId });
          // Continue - maybe files are already in GitHub
        }
      }
      
      if (emitEvent) {
        emitEvent({
          type: "status_update",
          stage: "running",
          message: "🚀 Starting Expo development server...",
          timestamp: new Date().toISOString(),
        });
      }
      
      // Start Expo inside Daytona instead of creating Snack
      try {
        const { startExpoWebPreview } = await import("./services/expo");
        const expoPreview = await startExpoWebPreview(userId, projectId, workspaceId, emitEvent);
        
        if (expoPreview && expoPreview.previewUrl) {
          // Save preview URL
          const { savePreviewUrl } = await import("./services/expo");
          await savePreviewUrl(userId, projectId, expoPreview.previewUrl);
          
          // Build comprehensive preview message with both URLs
          let previewMessage = "✅ Expo app generated successfully!\n\n🌐 Preview Ready:";
          if (expoPreview.webUrl) {
            previewMessage += `\n📱 Web Preview: ${expoPreview.webUrl}`;
          }
          if (expoPreview.qrUrl) {
            previewMessage += `\n📲 Expo Go (QR): ${expoPreview.qrUrl}`;
          }
          
          // Replace any "stable state" or error messages with success message when Expo is ready
          if (finalResult?.includes("stable state") || finalResult?.includes("done as much as I can")) {
            finalResult = previewMessage;
          } else if (finalResult) {
            // If we have a different finalResult, append the preview URLs
            finalResult = finalResult + `\n\n${previewMessage}`;
          } else {
            finalResult = previewMessage;
          }
          
          if (emitEvent) {
            emitEvent({
              type: "status_update",
              stage: "done",
              message: `✅ Expo app generated! Preview available at: ${expoPreview.previewUrl}`,
              timestamp: new Date().toISOString(),
            });
          }
          
          await logInfo("ExpoPreviewCreatedAfterBuild", {
            projectId,
            webUrl: expoPreview.webUrl,
            qrUrl: expoPreview.qrUrl
          }, { userId, projectId });
        }
      } catch (expoErr: any) {
        await logWarn("ExpoPreviewFailed", {
          error: expoErr.message,
          workspaceId
        }, { userId, projectId });
        
        // Fallback: try creating Snack preview if Expo fails
        if (emitEvent) {
          emitEvent({
            type: "status_update",
            stage: "running",
            message: "Creating Expo Snack preview as fallback...",
            timestamp: new Date().toISOString(),
          });
        }
        
        try {
          const { createSnackPreviewFromFiles } = await import("./services/snack");
          const { githubListFiles, githubReadFile } = await import("./services/github");
          
          const appFiles = await githubListFiles(".", "main", userId, projectId, undefined, true);
          const snackFiles: Record<string, string> = {};
          
          for (const file of appFiles.slice(0, 50)) {
            if (file.type === "file" && 
                (file.path.match(/\.(tsx|ts|jsx|js|json)$/) && 
                 !file.path.match(/(\.env|\.git|node_modules|README|\.gitignore|\.app-metadata\.json)/))) {
              try {
                const content = await githubReadFile(file.path, "main", userId, projectId);
                snackFiles[file.path] = content;
              } catch {
                // Skip files that can't be read
              }
            }
          }
          
          const hasAppFile = Object.keys(snackFiles).some(path => 
            path === "App.tsx" || path === "App.js" || 
            path.endsWith("/App.tsx") || path.endsWith("/App.js")
          );
          
          if (hasAppFile && Object.keys(snackFiles).length > 0) {
            const snackUrl = await createSnackPreviewFromFiles(snackFiles, userId, projectId);
            if (snackUrl) {
              const { savePreviewUrl } = await import("./services/expo");
              await savePreviewUrl(userId, projectId, snackUrl);
              
              if (finalResult?.includes("stable state") || finalResult?.includes("done as much as I can")) {
                finalResult = `✅ Expo app generated successfully!\n\n🌐 Snack Preview Ready:\n${snackUrl}`;
              } else if (finalResult) {
                finalResult = finalResult + `\n\n🌐 Snack Preview Ready:\n${snackUrl}`;
              } else {
                finalResult = `✅ Expo app generated successfully!\n\n🌐 Snack Preview Ready:\n${snackUrl}`;
              }
              
              if (emitEvent) {
                emitEvent({
                  type: "status_update",
                  stage: "done",
                  message: `✅ Expo app generated! Snack preview available at: ${snackUrl}`,
                  timestamp: new Date().toISOString(),
                });
              }
              
              await logInfo("SnackPreviewCreatedAfterBuild", {
                projectId,
                snackUrl
              }, { userId, projectId });
            }
          }
        } catch (snackErr: any) {
          await logWarn("SnackPreviewFailed", {
            projectId,
            error: snackErr.message
          }, { userId, projectId });
        }
      }
    } catch (previewErr: any) {
      await logWarn("PreviewFailed", {
        projectId,
        error: previewErr.message
      }, { userId, projectId });
    }
  }

  // Determine final stop reason
  if (!stopReason) {
    stopReason = iteration >= maxIterations ? "max_iterations" : "completed";
  }
  
  const stats = getUsageStats(userId, projectId, isNewAppBuild);
  
  // Log final result with detailed metrics
  await logInfo(
    "AgentComplete",
    { 
      iteration, 
      maxIterations,
      actionsCount: actions.length,
      hasResult: !!finalResult,
      stopReason,
      tokensUsed: stats.tokensUsed,
      tokensLimit: stats.tokensLimit,
      percentageUsed: stats.percentageUsed.toFixed(1) + "%",
      consecutiveNoOps,
      lastTool: lastToolName,
      useSummarizedContext
    },
    { userId, projectId }
  );

  // Emit completion event
  if (emitEvent) {
    emitEvent({
      type: "status_update",
      stage: "done",
      message: createStageMessage("done"),
      timestamp: new Date().toISOString(),
    });
  }

  // Get GitHub repo name from memory if it exists
  let githubRepo: string | undefined;
  try {
    const repoName = await memoryGet<string>(userId, projectId, "repoName");
    if (repoName) {
      githubRepo = repoName;
    }
  } catch (err) {
    // Don't fail if we can't get the repo name
  }

  return {
    plan: extractedPlan,
    actions,
    result: finalResult || "Execution completed",
    next: extractedNext,
    stopReason: stopReason || "completed",
    iteration,
    tokensUsed: totalTokens,
    githubRepo,
  };
}

// CLI entry point for testing
if (require.main === module) {
  (async () => {
    const goal = process.argv.slice(2).join(" ") || "List files in the repository root";
    console.log(`\n🎯 Goal: ${goal}\n`);
    
    try {
      const result = await planAndExecute(goal, {
        projectId: "cli-test",
        model: "claude-sonnet-4-20250514",
      });
      
      console.log("\n✅ Agent Execution Complete");
      console.log("==================");
      if (result.plan) {
        console.log(`\n📋 PLAN:\n${result.plan}`);
      }
      console.log(`\n🔧 ACTIONS (${result.actions.length}):`);
      result.actions.forEach((a, i) => console.log(`  ${i + 1}. ${a}`));
      console.log(`\n📊 RESULT:\n${result.result}`);
      if (result.next) {
        console.log(`\n➡️  NEXT:\n${result.next}`);
      }
    } catch (error: any) {
      console.error("\n❌ Error:", error.message);
      process.exit(1);
    }
  })();
}


