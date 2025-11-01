/**
 * Response formatter for user-friendly chat messages
 * 
 * Transforms technical agent results into natural, friendly language
 * that hides sensitive/technical details and focuses on outcomes.
 */

import { sanitizeResponse, friendlyFallback, getUserFriendlyError, containsTechnicalContent } from "../../agent/utils/sanitize";

export type AgentResult = {
  plan?: string;
  actions: string[];
  result: string;
  next?: string;
};

export type ResponseContext = {
  userId?: string;
  projectId?: string;
  userPrompt?: string;
  chatType?: "normal" | "developer";
};

/**
 * Remove technical details from text
 */
function sanitizeTechnicalDetails(text: string): string {
  let sanitized = text;

  // Remove file paths
  sanitized = sanitized.replace(/[a-z]:\\[^\s]+/gi, "[file path]");
  sanitized = sanitized.replace(/\/[^\s]+/g, (match) => {
    if (match.includes(".") && match.length < 50) return "[file]";
    return match;
  });

  // Remove code blocks (but preserve their meaning)
  sanitized = sanitized.replace(/```[\s\S]*?```/g, "[code snippet]");
  sanitized = sanitized.replace(/`[^`\n]+`/g, "[code]");

  // Remove JSON structures (but be careful not to remove our own placeholders)
  sanitized = sanitized.replace(/\{[^\[\]]*\{[^}]*\}[\s\S]*?\}/g, "[data]");
  sanitized = sanitized.replace(/(\{|\[)"[^"]+":\s*"[^"]+"(\}|,)/g, "[data]");
  
  // Only remove long arrays, preserve short ones
  sanitized = sanitized.replace(/\[[\s\S]{100,}?\]/g, "[data]");

  // Remove URLs, but preserve Snack URLs
  sanitized = sanitized.replace(/https?:\/\/(?!snack\.expo\.dev)[^\s]+/g, "[link]");

  // Remove repository identifiers
  sanitized = sanitized.replace(/github\.com\/[^\s]+/gi, "[repository]");
  sanitized = sanitized.replace(/repo[:\s]+[^\s]+/gi, "[repository]");

  // Remove system paths
  sanitized = sanitized.replace(/\/usr\/[^\s]+/g, "[system path]");
  sanitized = sanitized.replace(/\/var\/[^\s]+/g, "[system path]");
  sanitized = sanitized.replace(/\/tmp\/[^\s]+/g, "[temporary file]");

  // Remove UUIDs and hashes
  sanitized = sanitized.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]");
  sanitized = sanitized.replace(/[0-9a-f]{32,}/gi, "[hash]");

  // Remove command outputs that look technical
  sanitized = sanitized.replace(/exit code:?\s*\d+/gi, "");
  sanitized = sanitized.replace(/status:?\s*\d+/gi, "");

  // Clean up multiple spaces
  sanitized = sanitized.replace(/\s+/g, " ").trim();

  return sanitized;
}

/**
 * Simplify tool action names for user-friendly display
 */
function simplifyActionName(action: string): string {
  let simplified = action;

  // Convert tool names to friendly descriptions
  simplified = simplified.replace(/github_read_file\(/gi, "Reading ");
  simplified = simplified.replace(/github_list_files\(/gi, "Listing files in ");
  simplified = simplified.replace(/github_commit_changes\(/gi, "Saving changes to ");
  simplified = simplified.replace(/github_create_branch\(/gi, "Creating branch: ");
  simplified = simplified.replace(/github_merge_branch\(/gi, "Merging ");
  simplified = simplified.replace(/daytona_run_command\(/gi, "Running command: ");
  simplified = simplified.replace(/daytona_install_dependency\(/gi, "Installing ");
  simplified = simplified.replace(/daytona_run_tests\(/gi, "Running tests");
  simplified = simplified.replace(/search_web\(/gi, "Searching for ");
  simplified = simplified.replace(/memory_get\(/gi, "Retrieving ");
  simplified = simplified.replace(/memory_set\(/gi, "Saving ");

  // Remove technical arguments
  simplified = simplified.replace(/,\s*\{[\s\S]*?\}\)?/g, "");
  simplified = simplified.replace(/\)$/g, "");

  // Clean up
  simplified = simplified.trim();
  
  if (!simplified) return "Completed task";
  return simplified;
}

/**
 * Extract user-friendly summary from actions
 * Filters out internal/tool messages for normal chat
 */
function summarizeActions(actions: string[], filterInternal: boolean = true): string {
  if (actions.length === 0) {
    return "";
  }

  let simplified = actions
    .map(simplifyActionName)
    .filter((a, i, arr) => arr.indexOf(a) === i); // deduplicate

  // Filter out internal/tool messages for normal chat
  if (filterInternal) {
    simplified = simplified.filter(a => {
      const lower = a.toLowerCase();
      return !/(github_|daytona_|list files|read file|tool|executed|completed \d+|fetch failed|connectivity)/i.test(lower);
    });
  }

  if (simplified.length === 0) {
    return "";
  }

  if (simplified.length === 1) {
    return `I ${simplified[0].toLowerCase()}.`;
  }

  if (simplified.length <= 3) {
    const last = simplified.pop();
    const rest = simplified.join(", ");
    return `I ${rest.toLowerCase()}, and ${last?.toLowerCase()}.`;
  }

  return `I completed ${simplified.length} tasks, including ${simplified.slice(0, 2).join(", ").toLowerCase()}, and more.`;
}

/**
 * Check if user prompt indicates a mobile app build request
 */
function isMobileAppBuildRequest(userPrompt?: string): boolean {
  if (!userPrompt) return false;
  const lower = userPrompt.toLowerCase();
  return /(build|create|make|generate).*app/i.test(lower) ||
         /(todo|mobile|react native|expo).*app/i.test(lower) ||
         /app.*(todo|mobile|react native|expo)/i.test(lower);
}

/**
 * Format agent result into user-friendly message
 */
export function formatUserResponse(
  agentResult: AgentResult,
  context?: ResponseContext
): string {
  const { plan, actions, result, next } = agentResult;
  const chatType = context?.chatType || "normal";

  // For developer chat, return raw result
  if (chatType === "developer") {
    let devMessage = "";
    if (plan) devMessage += `**Plan:**\n${plan}\n\n`;
    if (actions.length > 0) {
      devMessage += `**Actions:**\n${actions.map((a, i) => `${i + 1}. ${a}`).join("\n")}\n\n`;
    }
    devMessage += `**Result:**\n${result}`;
    if (next) devMessage += `\n\n**Next:**\n${next}`;
    return devMessage;
  }

  // For normal chat, check if this is a mobile app build request
  const isAppBuild = isMobileAppBuildRequest(context?.userPrompt);
  
  // Filter out all tool/internal messages from result
  let cleanedResult = result || "";
  
  // Remove tool execution messages and internal details
  cleanedResult = cleanedResult.replace(/I completed \d+ tasks?[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/I listed files?[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/I read files?[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/I executed[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/github_\w+\([^)]*\)/gi, "");
  cleanedResult = cleanedResult.replace(/daytona_\w+\([^)]*\)/gi, "");
  cleanedResult = cleanedResult.replace(/had connectivity issues?[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/connectivity issues? with[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/fetch failed[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/I had[^\n]*(error|issue|problem)[^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/Tool: [^\n]*/gi, "");
  cleanedResult = cleanedResult.replace(/\[github_\w+\]/gi, "");
  cleanedResult = cleanedResult.replace(/\[daytona_\w+\]/gi, "");
  
  // Remove lines containing tool names or technical operations
  const lines = cleanedResult.split("\n");
  cleanedResult = lines
    .filter(line => {
      const lower = line.toLowerCase();
      return !/(github_|daytona_|list_files|read_file|commit_changes|run_command|install_dependency|I completed \d+ tasks|had connectivity|fetch failed)/i.test(lower);
    })
    .join("\n");
  
  // Clean up multiple blank lines
  cleanedResult = cleanedResult.replace(/\n{3,}/g, "\n\n").trim();
  
  // Check if result contains the 4-section mobile app build format
  const hasFourSectionFormat = /Flow is coming right up|App Overview|Screens I'll create|Style|Next/i.test(cleanedResult);
  
  if (isAppBuild || hasFourSectionFormat) {
    // Extract and format the 4-section response
    let formatted = cleanedResult;
    
    // If it doesn't already have the format, but is a build request, preserve the result structure
    if (!hasFourSectionFormat && cleanedResult.trim()) {
      // Try to preserve any existing structured content
      formatted = cleanedResult;
    }
    
    // Clean up any remaining technical details
    formatted = sanitizeTechnicalDetails(formatted);
    
    // Ensure proper formatting
    formatted = formatted
      .replace(/\*\*RESULT:\*\*/gi, "")
      .replace(/RESULT:\s*/gi, "")
      .replace(/\*\*PLAN:\*\*/gi, "")
      .replace(/PLAN:\s*/gi, "")
      .replace(/\*\*ACTION:\*\*/gi, "")
      .replace(/ACTION:\s*/gi, "")
      .trim();
    
    // If formatted result exists and is meaningful, return it
    if (formatted && formatted.length > 20) {
      return formatted;
    }
  }

  // For normal chat (non-build), create friendly message
  let message = "";

  // Start with friendly greeting - but skip action summary if it contains tool names
  const actionSummary = summarizeActions(actions, true); // Filter internal messages
  if (actionSummary && !/(github_|daytona_|tool|executed|completed \d+ tasks)/i.test(actionSummary)) {
    message += actionSummary + " ";
  }

  // Sanitize result - use the centralized sanitizer
  let sanitizedResult = result || "Task completed successfully.";
  
  // Apply sanitization for normal chat (check for technical content)
  if (chatType === "normal" && containsTechnicalContent(sanitizedResult)) {
    sanitizedResult = sanitizeResponse(sanitizedResult, true);
  } else {
    // Still sanitize technical details even if not flagged
    sanitizedResult = sanitizeTechnicalDetails(sanitizedResult);
  }
  
  // Try to extract a friendly summary from the result
  if (sanitizedResult && sanitizedResult.length > 0) {
    // If result looks like it contains technical details, summarize it
    if (sanitizedResult.includes("[code]") || sanitizedResult.includes("[file]") || sanitizedResult.includes("[data]")) {
      // Extract the friendly parts
      const friendlyParts = sanitizedResult
        .split(/\[.*?\]/)
        .map(p => p.trim())
        .filter(p => p.length > 10)
        .slice(0, 2);

      if (friendlyParts.length > 0) {
        message += friendlyParts.join(" ") + ". ";
      } else {
        message += "Everything looks good! ";
      }
    } else {
      // Use the result directly if it's already friendly
      const cleanResult = sanitizedResult
        .replace(/PLAN:\s*/gi, "")
        .replace(/ACTION:\s*/gi, "")
        .replace(/RESULT:\s*/gi, "")
        .replace(/NEXT:\s*/gi, "")
        .trim();

      if (cleanResult && cleanResult.length > 5) {
        message += cleanResult.substring(0, 200);
        if (cleanResult.length > 200) message += "...";
        message += " ";
      }
    }
  }

  // Add next steps if available
  if (next && next.trim().length > 10) {
    const sanitizedNext = sanitizeTechnicalDetails(next);
    if (sanitizedNext && !sanitizedNext.includes("[code]") && !sanitizedNext.includes("[file]")) {
      message += `\n\nNext steps: ${sanitizedNext.substring(0, 150)}`;
      if (sanitizedNext.length > 150) message += "...";
    }
  }

  // If message is empty or was sanitized, provide a default friendly response
  if (!message.trim() || message === friendlyFallback()) {
    if (actions.length > 0) {
      message = "I've completed your request successfully! ";
      if (actions.length === 1) {
        message += "The changes have been applied.";
      } else {
        message += `I've completed ${actions.length} tasks for you.`;
      }
    } else {
      // Use friendly fallback
      message = friendlyFallback();
    }
  }

  // Clean up the message
  message = message
    .replace(/\s+/g, " ")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();

  // Ensure it's friendly and natural
  if (!message.endsWith(".") && !message.endsWith("!") && !message.endsWith("?")) {
    message += ".";
  }

  return message;
}

/**
 * Format error messages for users
 */
export function formatErrorResponse(error: Error | string, context?: ResponseContext): string {
  const chatType = context?.chatType || "normal";
  const errorMessage = typeof error === "string" ? error : error.message;

  if (chatType === "developer") {
    return `Error: ${errorMessage}`;
  }

  // Use centralized sanitizer for user-friendly errors
  return getUserFriendlyError(errorMessage);
}

/**
 * Format status updates for user display
 */
export function formatStatusUpdate(stage: string, toolName?: string): string {
  const stageMessages: Record<string, string> = {
    planning: "I'm planning the best approach...",
    searching: "I'm looking up the best way to do this...",
    reading: "I'm reviewing your code...",
    editing: "I'm making the changes...",
    committing: "I'm saving the changes...",
    testing: "I'm testing to make sure everything works...",
    running: "I'm running the necessary commands...",
    done: "All done!",
  };

  let message = stageMessages[stage] || "Working on it...";

  // Add tool-specific context if available
  if (toolName) {
    const toolMessages: Record<string, string> = {
      github_read_file: "Reading files...",
      github_list_files: "Checking what files are available...",
      github_commit_changes: "Saving your changes...",
      github_create_branch: "Creating a new branch...",
      daytona_run_command: "Running commands...",
      daytona_install_dependency: "Installing dependencies...",
      search_web: "Searching for information...",
    };

    const toolMessage = toolMessages[toolName];
    if (toolMessage) {
      message = toolMessage;
    }
  }

  return message;
}

