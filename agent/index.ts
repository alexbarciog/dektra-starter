export * from "./agent";
export * from "./services/github";
export * from "./services/daytona";
export * from "./services/memory";
export * from "./services/search";

// Explicitly export daytonaPreviewWeb for easier access
export { daytonaPreviewWeb } from "./services/daytona";

import { planAndExecute, initAgent, AgentConfig } from "./agent";
import { memoryGet } from "./services/memory";

/**
 * Run a complete agent cycle with enhanced logging.
 * 
 * @param params.userMessage - The user's prompt/goal
 * @param params.userId - User identifier for memory isolation
 * @param params.projectId - Project identifier for memory context
 * @param params.workspaceId - Optional Daytona workspace ID
 */
export async function runAgentCycle(params: {
  userMessage: string;
  userId: string;
  projectId: string;
  workspaceId?: string;
}) {
  const { userMessage, userId, projectId, workspaceId } = params;
  
  console.log("\n" + "=".repeat(60));
  console.log("🤖 Claude Code Agent - Starting Cycle");
  console.log("=".repeat(60));
  console.log(`\n📝 User Message:\n   ${userMessage}\n`);
  
  if (workspaceId) {
    console.log(`🔧 Workspace: ${workspaceId}`);
  }
  console.log(`👤 User ID: ${userId}`);
  console.log(`💾 Project ID: ${projectId}\n`);

  // Load previous context if available (scoped to userId and projectId)
  try {
    const context = await memoryGet<string>(userId, projectId, "context");
    if (context) {
      console.log("📚 Loaded previous context from memory\n");
    }
  } catch (e) {
    // Ignore if no context exists
  }

  const config: AgentConfig = {
    userId,
    projectId,
    model: "claude-sonnet-4-20250514",
    maxTokens: 4096,
    onIteration: (iteration, claudeText, toolCalls) => {
      console.log(`\n[Iteration ${iteration}]`);
      
      if (claudeText) {
        console.log("🧠 Claude's reasoning:");
        // Indent each line for readability
        const lines = claudeText.split("\n");
        lines.forEach(line => {
          if (line.trim()) {
            console.log(`   ${line}`);
          }
        });
      }
      
      if (toolCalls && toolCalls.length > 0) {
        console.log(`🔧 Tool calls: ${toolCalls.join(", ")}`);
      }
      
      console.log("");
    },
  };

  console.log("🧠 Calling Claude with tool access...\n");
  console.log("-".repeat(60));

  const startTime = Date.now();

  try {
    const result = await planAndExecute(userMessage, config);

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log("-".repeat(60));
    console.log("\n✅ Agent Cycle Complete");
    console.log("=".repeat(60));

    // Display PLAN
    if (result.plan) {
      console.log("\n📋 PLAN:");
      console.log(result.plan);
    }

    // Display ACTIONS
    if (result.actions.length > 0) {
      console.log(`\n🔧 ACTIONS (${result.actions.length}):`);
      result.actions.forEach((action, i) => {
        console.log(`   ${i + 1}. ${action}`);
      });
    } else {
      console.log("\n🔧 ACTIONS: (none)");
    }

    // Display RESULT
    console.log("\n📊 RESULT:");
    console.log(result.result);

    // Display NEXT
    if (result.next) {
      console.log("\n➡️  NEXT:");
      console.log(result.next);
    }

    console.log(`\n⏱️  Duration: ${duration}s`);
    console.log("=".repeat(60) + "\n");

    return result;
  } catch (error: any) {
    console.error("\n❌ Error during agent cycle:");
    console.error(`   ${error.message}\n`);
    throw error;
  }
}

// CLI entry point
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    
    if (args.length === 0) {
      console.log("Usage: npx tsx agent/index.ts <prompt> <userId> <projectId> [workspaceId]");
      console.log("\nExample:");
      console.log('  npx tsx agent/index.ts "List all files in the repo" user-123 my-project ws-123');
      process.exit(1);
    }

    const userMessage = args[0];
    const userId = args[1] || "default-user";
    const projectId = args[2] || "cli-session";
    const workspaceId = args[3];

    try {
      await runAgentCycle({
        userMessage,
        userId,
        projectId,
        workspaceId,
      });
    } catch (error: any) {
      console.error("\n💥 Fatal error:", error.message);
      process.exit(1);
    }
  })();
}

