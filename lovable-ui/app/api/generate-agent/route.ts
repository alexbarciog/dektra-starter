import { NextRequest } from "next/server";
import path from "path";
import * as dotenv from "dotenv";
import { planAndExecute, AgentConfig, AgentResult } from "../../../../agent";
import { AgentEvent } from "../../../../agent/utils/events";
import { formatUserResponse, formatErrorResponse, formatStatusUpdate, ResponseContext } from "@/utils/response-formatter";
import { resetOctokit } from "../../../../agent/services/github";
import { resetDaytonaConfig } from "../../../../agent/services/daytona";

/**
 * Load environment variables from .env files
 * This ensures agent code can access GITHUB_TOKEN, DAYTONA_API_KEY, etc.
 * Next.js auto-loads .env.local, but we need to explicitly load .env from repo root
 * and ensure the variables are available when the agent code runs.
 */
function loadEnvironmentVariables() {
  // CRITICAL: Next.js loads .env.local automatically, but we need to load .env from repo root
  // Load in this order so .env.local can override .env values:
  
  // 1. Load from repo root (one level up from lovable-ui)
  const rootEnvPath = path.resolve(process.cwd(), "../.env");
  const rootResult = dotenv.config({ path: rootEnvPath });
  
  // 2. Load from lovable-ui/.env.local (Next.js convention, overrides .env)
  const localEnvPath = path.resolve(process.cwd(), ".env.local");
  const localResult = dotenv.config({ path: localEnvPath, override: true });
  
  // 3. Also try .env in lovable-ui (fallback)
  const lovableEnvPath = path.resolve(process.cwd(), ".env");
  const lovableResult = dotenv.config({ path: lovableEnvPath, override: true });
  
  // Force refresh of cached instances after loading env
  // This ensures token and config changes are picked up immediately (no stale cached instances)
  resetOctokit();
  resetDaytonaConfig();
  
  // Debug logging
  console.log("[Agent API] Environment loading:");
  console.log("  Root .env:", rootEnvPath, "- Loaded:", !rootResult.error);
  console.log("  Local .env.local:", localEnvPath, "- Loaded:", !localResult.error);
  console.log("  Lovable .env:", lovableEnvPath, "- Loaded:", !lovableResult.error);
  
  console.log("[Agent API] Environment variables:");
  console.log("  GITHUB_TOKEN:", process.env.GITHUB_TOKEN ? `Present (${process.env.GITHUB_TOKEN.length} chars)` : "MISSING");
  console.log("  DAYTONA_API_KEY:", process.env.DAYTONA_API_KEY ? `Present (${process.env.DAYTONA_API_KEY.length} chars)` : "MISSING");
  console.log("  DAYTONA_API_URL:", process.env.DAYTONA_API_URL || process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "MISSING (will use default: https://app.daytona.io/api)");
  console.log("  DAYTONA_BASE_URL:", process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "MISSING");
  console.log("  DAYTONA_URL:", process.env.DAYTONA_URL || "MISSING");
  
  // Log any errors from dotenv loading
  if (rootResult.error && rootResult.error.code !== "ENOENT") {
    console.warn("[Agent API] Root .env loading error:", rootResult.error.message);
  }
  if (localResult.error && localResult.error.code !== "ENOENT") {
    console.warn("[Agent API] Local .env.local loading error:", localResult.error.message);
  }
  if (lovableResult.error && lovableResult.error.code !== "ENOENT") {
    console.warn("[Agent API] Lovable .env loading error:", lovableResult.error.message);
  }
  
  // CRITICAL: Verify required env vars are present
  const missing: string[] = [];
  if (!process.env.GITHUB_TOKEN) missing.push("GITHUB_TOKEN");
  if (!process.env.DAYTONA_API_KEY) missing.push("DAYTONA_API_KEY");
  
  if (missing.length > 0) {
    console.error(`[Agent API] CRITICAL: Missing required environment variables: ${missing.join(", ")}`);
    console.error(`[Agent API] Please ensure these are set in .env (repo root) or .env.local (lovable-ui)`);
  }
}

// Load environment variables at module level (for initial setup)
loadEnvironmentVariables();

export async function POST(req: NextRequest) {
  try {
    // Reload environment variables on each request to ensure fresh values
    // This is important because Next.js may cache the module, and env vars might change
    loadEnvironmentVariables();
    
    const { prompt, userId, projectId, chatType, githubRepo } = await req.json();
    
    // Set GITHUB_REPO after loading env to ensure it's not overwritten
    if (githubRepo) {
      process.env.GITHUB_REPO = githubRepo;
    }

    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Prompt is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    if (!userId || !projectId) {
      return new Response(
        JSON.stringify({ error: "userId and projectId are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Verify critical environment variables are present
    if (!process.env.GITHUB_TOKEN) {
      console.error("[Agent API] GITHUB_TOKEN is missing!");
      return new Response(
        JSON.stringify({ error: "GITHUB_TOKEN is not configured. Please check your .env file." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    console.log("[Agent API] Starting generation:", { prompt, userId, projectId, githubRepo });
    console.log("[Agent API] GITHUB_TOKEN verified - length:", process.env.GITHUB_TOKEN.length);
    if (githubRepo) {
      console.log("[Agent API] Using explicit githubRepo:", githubRepo);
    }

    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();
    
    // Track stream state to prevent double-closing
    let streamClosed = false;
    let streamAborted = false;

    // Helper function to safely write to stream
    const safeWrite = async (data: Uint8Array): Promise<void> => {
      if (streamClosed || streamAborted) {
        return; // Ignore writes after stream is closed or aborted
      }
      
      try {
        await writer.write(data);
      } catch (err: any) {
        const errMessage = err?.message || String(err);
        if (
          err.name === "AbortError" ||
          errMessage.includes("ResponseAborted") ||
          errMessage.includes("Invalid state") ||
          errMessage.includes("closed")
        ) {
          streamAborted = true;
          console.warn("[generate-agent] Stream write failed (likely aborted):", errMessage);
        } else {
          console.error("[generate-agent] Unexpected write error:", err);
          throw err; // Re-throw unexpected errors
        }
      }
    };

    // Helper function to safely close stream
    const safeClose = async (): Promise<void> => {
      if (streamClosed) {
        return; // Already closed, ignore
      }
      
      streamClosed = true;
      try {
        await writer.close();
      } catch (err: any) {
        const errMessage = err?.message || String(err);
        if (
          err.name === "AbortError" ||
          errMessage.includes("ResponseAborted") ||
          errMessage.includes("Invalid state") ||
          errMessage.includes("closed")
        ) {
          // Stream already closed/aborted, this is expected
          console.warn("[generate-agent] Stream already closed/aborted during close:", errMessage);
        } else {
          console.error("[generate-agent] Unexpected close error:", err);
        }
      }
    };

    // Abort handler for client disconnects
    const abortHandler = () => {
      console.warn("[generate-agent] Client disconnected — aborting stream.");
      streamAborted = true;
      safeClose().catch(() => {
        // Ignore errors during abort cleanup
      });
    };

    // Add abort listener
    req.signal.addEventListener("abort", abortHandler);

    // Response context for formatting (defined outside try/catch so it's available in error handler)
    const responseContext: ResponseContext = {
      userId,
      projectId,
      userPrompt: prompt,
      chatType: chatType || "normal",
    };

    (async () => {
      try {

        // Event emitter that streams events to the client
        const emitEvent = async (event: AgentEvent) => {
          // Don't emit if stream is already closed or aborted
          if (streamClosed || streamAborted) {
            return;
          }
          
          // Handle activity events separately
          if (event.type === "activity") {
            await safeWrite(
              encoder.encode(`data: ${JSON.stringify({
                type: "activity",
                content: {
                  icon: event.activityIcon || "settings",
                  message: event.activityMessage || event.message,
                  status: event.activityStatus || "in_progress",
                },
                toolName: event.toolName,
                timestamp: event.timestamp,
              })}\n\n`)
            );
            return; // Don't process activity as status_update
          }
          
          // Handle file_action events separately
          if (event.type === "file_action" && event.fileAction && event.filePath) {
            // For normal chat, format file actions as cards
            if (responseContext.chatType === "normal") {
              const actionEmoji = event.fileAction === "create" ? "🆕" : event.fileAction === "edit" ? "📄" : "👁️";
              const actionText = event.fileAction === "create" ? "Creating" : event.fileAction === "edit" ? "Editing" : "Viewing";
              
              await safeWrite(
                encoder.encode(`data: ${JSON.stringify({
                  type: "file_action",
                  action: event.fileAction,
                  file: event.filePath,
                  message: `${actionEmoji} ${actionText} ${event.filePath}`,
                  timestamp: event.timestamp,
                })}\n\n`)
              );
            } else {
              // For developer chat, show raw file action info
              await safeWrite(
                encoder.encode(`data: ${JSON.stringify({
                  type: "file_action",
                  action: event.fileAction,
                  file: event.filePath,
                  message: event.message,
                  timestamp: event.timestamp,
                })}\n\n`)
              );
            }
            return; // Don't process file_action as status_update
          }
          
          // Format status messages for normal chat
          let friendlyMessage = event.message;
          if (responseContext.chatType === "normal") {
            friendlyMessage = formatStatusUpdate(
              event.stage || "running",
              event.toolName
            );
          }

          await safeWrite(
            encoder.encode(`data: ${JSON.stringify({
              type: "status_update",
              stage: event.stage,
              message: friendlyMessage,
              toolName: responseContext.chatType === "developer" ? event.toolName : undefined,
              reasoning: responseContext.chatType === "developer" ? event.reasoning : undefined,
              timestamp: event.timestamp,
            })}\n\n`)
          );
        };

        // Determine prompt file path relative to repo root
        // process.cwd() in Next.js is the lovable-ui directory, so we go up one level to repo root
        const repoRoot = path.resolve(process.cwd(), "..");
        const promptsDir = process.env.PROMPTS_DIR || path.join(repoRoot, "agent", "prompts");

        // CRITICAL: Verify env vars are available before executing agent
        // The agent code reads from process.env, so we need to ensure they're loaded
        if (!process.env.GITHUB_TOKEN) {
          throw new Error("GITHUB_TOKEN is not available. Please check your .env or .env.local file.");
        }
        if (!process.env.DAYTONA_API_KEY) {
          console.warn("[Agent API] DAYTONA_API_KEY is not available. Daytona features will not work.");
        }

        console.log("[Agent API] Environment verified before agent execution:");
        console.log("  GITHUB_TOKEN:", process.env.GITHUB_TOKEN ? `${process.env.GITHUB_TOKEN.length} chars` : "MISSING");
        console.log("  GITHUB_REPO:", process.env.GITHUB_REPO || "NOT SET");
        console.log("  DAYTONA_API_KEY:", process.env.DAYTONA_API_KEY ? `${process.env.DAYTONA_API_KEY.length} chars` : "MISSING");
        console.log("  DAYTONA_API_URL:", process.env.DAYTONA_API_URL || process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "MISSING (will use default: https://app.daytona.io/api)");
        console.log("  DAYTONA_BASE_URL:", process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "MISSING");
        console.log("  ANTHROPIC_API_KEY:", process.env.ANTHROPIC_API_KEY ? `${process.env.ANTHROPIC_API_KEY.length} chars` : "MISSING");

        const config: AgentConfig = {
          userId,
          projectId,
          model: "claude-sonnet-4-20250514",
          maxTokens: 4096,
          promptsDir,
          emitEvent,
        };

        // Execute agent with event streaming
        // Check if aborted before starting
        if (req.signal.aborted) {
          console.warn("[generate-agent] Request aborted before agent execution");
          streamAborted = true;
          return;
        }

        const result = await planAndExecute(prompt, config);

        // Check again after execution (client might have disconnected during processing)
        if (streamAborted || streamClosed) {
          console.warn("[generate-agent] Stream aborted during agent execution, skipping result");
          return;
        }

        // Format response based on chat type
        const formattedResult = formatUserResponse(result, responseContext);

        // Send final result (formatted for normal chat, raw for developer chat)
        await safeWrite(
          encoder.encode(`data: ${JSON.stringify({
            type: "complete",
            result: formattedResult,
            githubRepo: result.githubRepo, // Include GitHub repo name for persistence
            // Include raw data for developer chat
            ...(responseContext.chatType === "developer" ? {
              plan: result.plan,
              actions: result.actions,
              rawResult: result.result,
              next: result.next,
            } : {}),
          })}\n\n`)
        );

        console.log("[Agent API] Generation complete");

        await safeWrite(encoder.encode("data: [DONE]\n\n"));
      } catch (error: any) {
        // Check if this is an abort error (expected and safe to ignore)
        if (
          error.name === "AbortError" ||
          error.message?.includes("ResponseAborted") ||
          streamAborted
        ) {
          console.warn("[generate-agent] Stream aborted, ignoring error.");
          return; // Exit gracefully without sending error to client
        }
        
        console.error("[Agent API] Unexpected error:", error);
        
        // Only send error if stream is still open
        if (!streamClosed && !streamAborted) {
          try {
            // Format error message for user-friendly display
            const formattedError = formatErrorResponse(error, responseContext);
            
            await safeWrite(
              encoder.encode(`data: ${JSON.stringify({
                type: "error",
                message: formattedError,
                ...(responseContext.chatType === "developer" ? {
                  rawError: error.message || String(error),
                  stack: error.stack,
                } : {}),
              })}\n\n`)
            );
            await safeWrite(encoder.encode("data: [DONE]\n\n"));
          } catch (writeErr) {
            // Ignore write errors during error handling (stream likely closed)
            console.warn("[generate-agent] Failed to write error response:", writeErr);
          }
        }
      } finally {
        // Always attempt to close stream and clean up
        await safeClose();
        
        // Remove abort listener
        try {
          req.signal.removeEventListener("abort", abortHandler);
        } catch (err) {
          // Ignore errors removing listener
        }
      }
    })();

    return new Response(stream.readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });

  } catch (error: any) {
    console.error("[Agent API] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
