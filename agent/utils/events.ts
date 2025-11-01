/**
 * Agent event emission system for real-time progress updates
 */

export type AgentEventStage = 
  | "planning" 
  | "searching" 
  | "reading" 
  | "editing" 
  | "committing" 
  | "testing" 
  | "running" 
  | "done";

export type AgentEvent = {
  type: "status_update" | "tool_start" | "tool_complete" | "reasoning" | "file_action" | "activity";
  stage?: AgentEventStage;
  message: string;
  toolName?: string;
  toolArgs?: unknown;
  toolResult?: unknown;
  reasoning?: string;
  timestamp?: string;
  // File action specific fields
  fileAction?: "create" | "edit" | "view";
  filePath?: string;
  // Activity specific fields
  activityIcon?: string;
  activityStatus?: "in_progress" | "completed" | "error";
  activityMessage?: string;
};

export type AgentEventEmitter = (event: AgentEvent) => void | Promise<void>;

/**
 * Helper to create stage messages with emojis
 */
export function createStageMessage(stage: AgentEventStage, details?: string): string {
  const messages: Record<AgentEventStage, string> = {
    planning: "🧠 Planning approach and steps...",
    searching: "🔍 Searching for best practices...",
    reading: "📖 Reading codebase files...",
    editing: "✏️ Editing code...",
    committing: "💾 Committing changes...",
    testing: "🧪 Running tests...",
    running: "🚀 Executing commands...",
    done: "✅ Task complete",
  };
  
  const base = messages[stage];
  return details ? `${base} ${details}` : base;
}

/**
 * Get icon and friendly message for a tool activity
 */
export function getActivityInfo(toolName: string, toolArgs?: any): { icon: string; message: string } {
  const toolInfo: Record<string, (args?: any) => { icon: string; message: string }> = {
    // GitHub tools
    github_read_file: (args) => ({
      icon: "file-text",
      message: args?.path ? `Reading file **${args.path}**` : "Reading file",
    }),
    github_list_files: (args) => ({
      icon: "folder",
      message: args?.dir ? `Listing files in **${args.dir}**` : "Listing directory contents",
    }),
    github_commit_changes: (args) => ({
      icon: "save",
      message: args?.path ? `Saving changes to **${args.path}**` : "Saving changes",
    }),
    github_create_branch: (args) => ({
      icon: "git-branch",
      message: args?.name ? `Creating branch **${args.name}**` : "Creating branch",
    }),
    github_merge_branch: (args) => ({
      icon: "git-merge",
      message: args?.source && args?.target 
        ? `Merging **${args.source}** into **${args.target}**`
        : "Merging branches",
    }),
    
    // Daytona tools
    daytona_write_file: (args) => ({
      icon: "file-plus",
      message: args?.filepath ? `Creating file **${args.filepath}**` : "Writing file",
    }),
    daytona_read_file: (args) => ({
      icon: "file-text",
      message: args?.filepath ? `Reading file **${args.filepath}**` : "Reading file",
    }),
    daytona_run_command: (args) => ({
      icon: "terminal",
      message: args?.command ? `Running command: \`${args.command.substring(0, 50)}${args.command.length > 50 ? '...' : ''}\`` : "Executing command",
    }),
    daytona_install_dependency: (args) => ({
      icon: "package",
      message: args?.package ? `Installing **${args.package}**` : "Installing dependency",
    }),
    daytona_run_tests: () => ({
      icon: "test-tube",
      message: "Running tests",
    }),
    daytona_get_logs: () => ({
      icon: "file-text",
      message: "Fetching logs",
    }),
    daytona_preview_web: () => ({
      icon: "globe",
      message: "Starting web preview",
    }),
    
    // Snack tools
    snack_create_preview: () => ({
      icon: "smartphone",
      message: "Creating preview",
    }),
    
    // Search tools
    search_web: (args) => ({
      icon: "search",
      message: args?.query ? `Searching for **${args.query}**` : "Searching web",
    }),
    
    // Memory tools
    memory_get: (args) => ({
      icon: "database",
      message: args?.key ? `Retrieving **${args.key}**` : "Retrieving stored value",
    }),
    memory_set: (args) => ({
      icon: "database",
      message: args?.key ? `Storing **${args.key}**` : "Storing value",
    }),
  };
  
  const handler = toolInfo[toolName];
  if (handler) {
    return handler(toolArgs);
  }
  
  // Default fallback
  return {
    icon: "settings",
    message: toolName.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
  };
}

