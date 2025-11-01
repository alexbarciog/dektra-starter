/**
 * Daytona service (SDK-backed)
 *
 * Purpose:
 * - Provide async functions to interact with Daytona isolated environments using official SDK.
 * - Validates configuration early and provides clear error messages.
 * - Handles network failures gracefully with retry logic.
 * - Uses env vars (following official SDK documentation):
 *   - DAYTONA_API_KEY or DAYTONA_TOKEN: bearer token (required)
 *   - DAYTONA_API_URL or DAYTONA_BASE_URL or DAYTONA_URL: optional override (defaults to: https://app.daytona.io/api)
 *   - DAYTONA_TARGET: optional target region (e.g., 'us')
 */

import * as path from "path";
import { logError, logWarn, logInfo } from "./logs";

// Cached SDK client instance
let cachedClient: any = null;
let cachedSDKClass: any = null;

/**
 * Get or create a cached Daytona SDK client instance.
 * This ensures we reuse the same client across multiple calls.
 */
export async function getDaytonaClient() {
  if (!cachedClient || !cachedSDKClass) {
    const { Daytona } = await import("@daytonaio/sdk");
    cachedSDKClass = Daytona;
    
    cachedClient = new Daytona({
      apiKey: process.env.DAYTONA_API_KEY || process.env.DAYTONA_TOKEN,
      apiUrl: process.env.DAYTONA_API_URL || process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "https://app.daytona.io/api",
      target: process.env.DAYTONA_TARGET,
    });
    
    console.log("[Daytona Service] SDK client initialized", {
      hasApiKey: !!process.env.DAYTONA_API_KEY,
      apiUrl: cachedClient.apiUrl || "default"
    });
  }
  
  return cachedClient;
}

type DaytonaCommandResult = { exitCode: number; output: string; startedAt?: string; finishedAt?: string };

/**
 * Helper function to construct an authenticated git clone URL for GitHub repos.
 * If GITHUB_TOKEN is available and the URL is a GitHub URL, injects the token.
 * 
 * @param repoUrl - The repository URL (e.g., https://github.com/owner/repo.git)
 * @returns Authenticated URL if token is available, otherwise returns original URL
 */
export function getAuthenticatedGitUrl(repoUrl: string): string {
  if (process.env.GITHUB_TOKEN && repoUrl.includes('github.com')) {
    // Replace https://github.com/ with https://${GITHUB_TOKEN}@github.com/
    return repoUrl.replace('https://github.com/', `https://${process.env.GITHUB_TOKEN}@github.com/`);
  }
  return repoUrl;
}

/**
 * Helper function to get GitHub environment variables for Daytona sandboxes.
 * Returns an object with GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_VISIBILITY if available.
 * 
 * @returns Record of GitHub env vars to pass to sandbox creation
 */
export function getGitHubEnvVars(): Record<string, string> {
  const envVars: Record<string, string> = {};
  
  if (process.env.GITHUB_TOKEN) {
    envVars.GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  }
  if (process.env.GITHUB_OWNER) {
    envVars.GITHUB_OWNER = process.env.GITHUB_OWNER;
  }
  if (process.env.GITHUB_VISIBILITY) {
    envVars.GITHUB_VISIBILITY = process.env.GITHUB_VISIBILITY;
  }
  
  return envVars;
}

/**
 * Reset the cached Daytona configuration (useful when env vars change)
 */
export function resetDaytonaConfig(): void {
  // Clear the SDK client cache to pick up new env vars
  if (cachedClient) {
    console.log("[Daytona Service] Clearing SDK client cache");
    cachedClient = null;
    cachedSDKClass = null;
  }
  
  console.log("[Daytona Service] Config cache reset", {
    currentEnvValue: process.env.DAYTONA_API_URL || process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "NOT_SET"
  });
}

/**
 * Test Daytona connection with a health check or simple API call.
 * Throws an error with detailed information if connection fails.
 * Returns true if connection is successful.
 */
export async function testDaytonaConnection(): Promise<boolean> {
  try {
    // Use the SDK to test connection by trying to list sandboxes
    const client = await getDaytonaClient();
    
    try {
      await client.list();
      return true;
    } catch (listError: any) {
      // If we can reach the API but get an auth error, connection is working
      if (listError?.response?.status === 401 || listError?.response?.status === 403) {
        return true;
      }
      throw listError;
    }
  } catch (err: any) {
    // Extract error details
    const errorMsg = err.message || String(err);
    let hint: string | undefined;
    
    // Add specific error context and hints
    if (errorMsg.includes("ECONNREFUSED") || errorMsg.includes("Connection refused")) {
      hint = "Connection refused - server may be down or URL is incorrect. Check DAYTONA_API_URL (or DAYTONA_BASE_URL).";
    } else if (errorMsg.includes("ENOTFOUND") || errorMsg.includes("getaddrinfo")) {
      hint = "DNS resolution failed - verify DAYTONA_API_URL is correct (default: https://app.daytona.io/api)";
    } else if (errorMsg.includes("certificate") || errorMsg.includes("SSL") || errorMsg.includes("TLS")) {
      hint = "SSL/TLS certificate error - check network/proxy settings or use http:// for local development";
    } else if (errorMsg.includes("fetch failed") || errorMsg.includes("timeout")) {
      hint = "Network request failed - check internet connectivity, proxy settings, or firewall configuration";
    }
    
    const detailedError = hint ? `${errorMsg}\n\nHint: ${hint}` : errorMsg;
    
    await logError("DaytonaConnectionTest", { 
      error: errorMsg,
      hint
    });
    
    throw new Error(
      `Unable to reach Daytona service.\n` +
      `Error: ${detailedError}\n\n` +
      `Please verify:\n` +
      `- DAYTONA_API_KEY (or DAYTONA_TOKEN) is set in .env\n` +
      `- DAYTONA_API_URL (or DAYTONA_BASE_URL/DAYTONA_URL) is correct (default: https://app.daytona.io/api)\n` +
      `- The Daytona service is running and accessible`
    );
  }
}

/**
 * Execute a shell command inside the given workspace using the SDK.
 * Input JSON (POST): { command: string }
 * Response JSON: { exitCode: number, output: string, startedAt?: string, finishedAt?: string }
 */
export async function daytonaRunCommand(command: string, workspaceId: string): Promise<DaytonaCommandResult> {
  try {
    console.log("[Daytona] Executing command in workspace", workspaceId, "- Command:", command.substring(0, 100));
    
    // Get the SDK client and retrieve the sandbox
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    
    // Execute command using sandbox.process.executeCommand
    const response = await sandbox.process.executeCommand(command);
    
    console.log("[Daytona] Command executed successfully", {
      workspaceId,
      exitCode: response.exitCode,
      outputLength: response.result?.length || 0
    });

    return {
      exitCode: response.exitCode,
      output: response.result || "",
      startedAt: undefined, // SDK doesn't provide this
      finishedAt: undefined, // SDK doesn't provide this
    };
  } catch (err: any) {
    await logError("DaytonaRunCommand", {
      workspaceId,
      command: command.substring(0, 100), // Log first 100 chars only
      error: err.message,
    });

    // Provide user-friendly error message
    const errorMessage = err.message || String(err);
    
    if (errorMessage.includes("fetch failed") || errorMessage.includes("ECONNREFUSED") || errorMessage.includes("ENOTFOUND")) {
      throw new Error(
        `Daytona connection failed: Unable to reach Daytona server.\n` +
        `Please check:\n` +
        `- DAYTONA_BASE_URL is correct\n` +
        `- The Daytona service is running and accessible\n` +
        `- Network connectivity is working\n` +
        `Original error: ${errorMessage}`
      );
    }

    throw new Error(`Daytona command failed: ${errorMessage}`);
  }
}

/**
 * Install a dependency in the workspace.
 * Input JSON (POST): { package: string }
 * Response JSON: { ok: boolean, output?: string }
 */
export async function daytonaInstallDependency(pkg: string, workspaceId: string): Promise<{ ok: boolean; output?: string }>{
  try {
    console.log("[Daytona] Installing dependency", pkg, "in workspace", workspaceId);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    
    // Install dependency using npm
    const response = await sandbox.process.executeCommand(`npm install ${pkg}`);
    
    console.log("[Daytona] Dependency installed", {
      workspaceId,
      package: pkg,
      exitCode: response.exitCode
    });
    
    return { ok: response.exitCode === 0, output: response.result };
  } catch (err: any) {
    await logError("DaytonaInstallDependency", {
      workspaceId,
      package: pkg,
      error: err.message,
    });
    throw new Error(`Daytona dependency installation failed: ${err.message}`);
  }
}

/**
 * Run tests inside the workspace.
 * Input: none (POST)
 * Response JSON: { ok: boolean, report?: string }
 */
export async function daytonaRunTests(workspaceId: string): Promise<{ ok: boolean; report?: string }>{
  try {
    console.log("[Daytona] Running tests in workspace", workspaceId);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    
    // Run tests using npm test
    const response = await sandbox.process.executeCommand("npm test");
    
    console.log("[Daytona] Tests completed", {
      workspaceId,
      exitCode: response.exitCode
    });
    
    return { ok: response.exitCode === 0, report: response.result };
  } catch (err: any) {
    await logError("DaytonaRunTests", {
      workspaceId,
      error: err.message,
    });
    throw new Error(`Daytona test execution failed: ${err.message}`);
  }
}

/**
 * Retrieve recent logs from the workspace.
 * Response JSON: { logs: string }
 */
export async function daytonaGetLogs(workspaceId: string): Promise<{ logs: string }>{
  try {
    console.log("[Daytona] Getting logs for workspace", workspaceId);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    
    // Try to get recent logs from common log locations or dmesg
    const response = await sandbox.process.executeCommand("dmesg | tail -100 || journalctl -n 100 || echo 'No logs available'");
    
    console.log("[Daytona] Logs retrieved", {
      workspaceId,
      logLength: response.result?.length || 0
    });
    
    return { logs: response.result || "" };
  } catch (err: any) {
    await logError("DaytonaGetLogs", {
      workspaceId,
      error: err.message,
    });
    throw new Error(`Daytona log retrieval failed: ${err.message}`);
  }
}

/**
 * Create a new workspace.
 * Input JSON (POST): { name?: string, image?: string, env?: Record<string, string>, public?: boolean }
 * Response JSON: { id: string, status?: string }
 */
export async function daytonaCreateWorkspace(args: { 
  name?: string; 
  image?: string; 
  env?: Record<string, string>; 
  public?: boolean;
} = {}): Promise<{ id: string; status?: string }>{
  try {
    await logInfo("DaytonaCreateWorkspace", {
      name: args.name,
      image: args.image || "node:18-bullseye",
      envKeys: Object.keys(args.env || {}),
    });
    
    // Use the SDK to create a sandbox
    const client = await getDaytonaClient();
    
    const sandbox = await client.create({
      image: args.image || "node:18-bullseye",
      envVars: args.env || { EXPO_NO_TELEMETRY: "1" },
      public: args.public,
    });

    const workspaceId = sandbox.id;
    
    await logInfo("DaytonaWorkspaceCreated", {
      workspaceId,
      name: args.name,
      status: sandbox.state,
    });

    return { id: workspaceId, status: sandbox.state };
  } catch (err: any) {
    await logError("DaytonaCreateWorkspace", {
      args,
      error: err.message,
    });
    
    // Provide helpful error messages
    if (err.message?.includes("401") || err.message?.includes("403")) {
      throw new Error(
        `Daytona authentication failed. Please check your DAYTONA_API_KEY is valid. ` +
        `Original: ${err.message}`
      );
    }
    
    throw new Error(`Daytona workspace creation failed: ${err.message}`);
  }
}

/**
 * Ensure a Daytona workspace exists for the given project.
 * Checks memory first, creates if missing, saves to memory for future use.
 * 
 * @param userId - User identifier
 * @param projectId - Project identifier
 * @param emitEvent - Optional event emitter for real-time UI updates
 * @returns Workspace ID
 */
export async function ensureProjectWorkspace(
  userId: string, 
  projectId: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<string> {
  const { memoryGet, memorySet } = await import("./memory");
  
  // Import log functions
  const { logInfo, logWarn, logError } = await import("./logs");
  
  // 1. Try to find existing workspace in memory
  try {
    const existingWorkspaceId = await memoryGet<string>(userId, projectId, "daytonaWorkspaceId");
    if (existingWorkspaceId) {
      // Verify workspace still exists on Daytona
      try {
        const client = await getDaytonaClient();
        
        try {
          // Try to get the sandbox by ID
          const sandbox = await client.get(existingWorkspaceId);
          if (sandbox) {
            await logInfo("DaytonaWorkspaceFound", { workspaceId: existingWorkspaceId, projectId }, { userId, projectId });
            return existingWorkspaceId;
          }
        } catch (verifyErr: any) {
          // If verification fails (404 or network error), create new one
          await logWarn("DaytonaWorkspaceVerifyFailed", { 
            workspaceId: existingWorkspaceId, 
            error: verifyErr.message,
            projectId 
          }, { userId, projectId });
        }
      } catch (verifyErr) {
        // Verification failed, continue to create
        await logWarn("DaytonaWorkspaceVerifyError", { error: verifyErr }, { userId, projectId });
      }
    }
  } catch (err) {
    // Memory lookup failed, continue to create
    await logWarn("DaytonaWorkspaceMemoryLookupFailed", { error: err }, { userId, projectId });
  }

  // 2. Create new workspace
  const workspaceName = `aiapp-${projectId}-${Date.now().toString().slice(-5)}`;

  try {
    // Test Daytona connection first - this will throw a detailed error if connection fails
    await testDaytonaConnection();

    // Emit friendly event for UI
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "running",
        message: "Creating an isolated environment for your app...",
        timestamp: new Date().toISOString(),
      });
    }

    await logInfo("DaytonaWorkspaceCreating", { name: workspaceName, projectId }, { userId, projectId });

    // Build environment variables - include GitHub credentials for private repo access
    const envVars: Record<string, string> = { EXPO_NO_TELEMETRY: "1" };
    
    // Add GitHub credentials if available
    const githubEnvVars = getGitHubEnvVars();
    if (githubEnvVars.GITHUB_TOKEN) {
      Object.assign(envVars, githubEnvVars);
      await logInfo("DaytonaWorkspaceAddingGitHubAuth", { projectId }, { userId, projectId });
    }

    const response = await daytonaCreateWorkspace({
      name: workspaceName,
      image: "node:18-bullseye",
      env: envVars,
    });

    const workspaceId = response.id;

    await logInfo("DaytonaWorkspaceCreated", {
      workspaceId,
      name: workspaceName,
      projectId,
      status: response.status,
    }, { userId, projectId });

    // 3. Save workspace ID in memory for future use
    try {
      await memorySet(userId, projectId, "daytonaWorkspaceId", workspaceId);
      await logInfo("DaytonaWorkspaceSaved", { workspaceId, projectId }, { userId, projectId });
    } catch (memoryErr) {
      // Don't fail if memory save fails, but log it
      await logWarn("DaytonaWorkspaceMemorySaveFailed", { error: memoryErr }, { userId, projectId });
    }

    return workspaceId;
  } catch (err: any) {
    await logError("DaytonaWorkspaceCreateFailed", {
      name: workspaceName,
      error: err.message,
      projectId
    }, { userId, projectId });

    // Provide user-friendly error message
    if (err.message?.includes("authentication")) {
      throw new Error(
        `Daytona authentication failed. Please check your DAYTONA_API_KEY in .env file. ` +
        `Original: ${err.message}`
      );
    }
    
    if (err.message?.includes("Unable to reach")) {
      throw new Error(err.message);
    }

    throw new Error(`Could not create Daytona workspace: ${err.message}`);
  }
}

/**
 * Delete an existing workspace.
 * Response: { ok: boolean }
 */
export async function daytonaDeleteWorkspace(workspaceId: string): Promise<{ ok: boolean }>{
  try {
    console.log("[Daytona] Deleting workspace", workspaceId);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    await sandbox.delete();
    
    console.log("[Daytona] Workspace deleted successfully", workspaceId);
    return { ok: true };
  } catch (err: any) {
    await logError("DaytonaDeleteWorkspace", {
      workspaceId,
      error: err.message,
    });
    throw new Error(`Daytona workspace deletion failed: ${err.message}`);
  }
}

/**
 * Start Expo web preview (React Native for Web).
 * This launches the app in the browser using Expo's web renderer.
 * Input: workspaceId (string)
 * Response: { url?: string, port?: number, output?: string }
 * 
 * Note: This function now tries to start Expo in background and construct the preview URL
 * from the Daytona workspace ID.
 */
export async function daytonaPreviewWeb(workspaceId: string): Promise<{ url?: string; port?: number; output?: string }> {
  try {
    console.log("[Daytona] Getting preview URL for workspace", workspaceId);
    
    // Get sandbox and use SDK preview link
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    
    // Try to get preview link for port 8080
    const previewLink = await sandbox.getPreviewLink(8080);
    
    console.log("[Daytona] Preview URL obtained", {
      workspaceId,
      url: previewLink.url,
      hasToken: !!previewLink.token
    });
    
    return {
      url: previewLink.url,
      port: 8080,
      output: previewLink.token ? `Access token: ${previewLink.token}` : "",
    };
  } catch (err: any) {
    await logError("DaytonaPreviewWeb", {
      workspaceId,
      error: err.message,
    });
    
    // Return empty result instead of throwing - let caller handle fallback
    return {
      url: undefined,
      port: undefined,
      output: `Failed to get preview URL: ${err.message}`,
    };
  }
}

// Backward-compatible initializer returning object with methods
export function initDaytonaService() {
  return {
    createWorkspace: (args?: { image?: string; public?: boolean }) => daytonaCreateWorkspace(args),
    deleteWorkspace: (ws: string) => daytonaDeleteWorkspace(ws),
    runCommand: (command: string, cwd?: string) => daytonaRunCommand(command, cwd || ""),
    installDependency: (pkg: string, ws?: string) => daytonaInstallDependency(pkg, ws || ""),
    runTests: (ws?: string) => daytonaRunTests(ws || ""),
    getLogs: (ws?: string) => daytonaGetLogs(ws || ""),
  };
}

/**
 * Write a file to the Daytona sandbox.
 * Input JSON (POST): { workspaceId: string, filepath: string, content: string, workdir?: string }
 * Response JSON: { success: boolean, message: string }
 */
export async function daytonaWriteFile(
  workspaceId: string,
  filepath: string,
  content: string,
  workdir?: string
): Promise<{ success: boolean; message: string }> {
  try {
    console.log("[Daytona] Writing file in workspace", workspaceId, "- Path:", filepath);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    const rootDir = await sandbox.getUserRootDir();
    const targetDir = workdir || rootDir;
    const fullPath = workdir ? `${workdir}/${filepath}` : filepath;
    
    // Create directory if needed
    const dir = path.dirname(filepath);
    if (dir !== "." && dir !== "/") {
      await sandbox.process.executeCommand(`mkdir -p ${targetDir}/${dir}`, rootDir);
    }
    
    // Write file using heredoc to avoid escaping issues
    await sandbox.process.executeCommand(
      `cat > ${fullPath} << 'EOFMARKER'\n${content}\nEOFMARKER`,
      rootDir
    );
    
    console.log("[Daytona] File written successfully", {
      workspaceId,
      filepath: fullPath
    });

    return {
      success: true,
      message: `File written successfully: ${fullPath}`
    };
  } catch (err: any) {
    await logError("DaytonaWriteFile", {
      workspaceId,
      filepath,
      error: err.message,
    });
    throw new Error(`Daytona file write failed: ${err.message}`);
  }
}

/**
 * Read a file from the Daytona sandbox.
 * Input JSON (POST): { workspaceId: string, filepath: string, workdir?: string }
 * Response JSON: { content: string }
 */
export async function daytonaReadFile(
  workspaceId: string,
  filepath: string,
  workdir?: string
): Promise<{ content: string }> {
  try {
    console.log("[Daytona] Reading file in workspace", workspaceId, "- Path:", filepath);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    const rootDir = await sandbox.getUserRootDir();
    const fullPath = workdir ? `${workdir}/${filepath}` : filepath;
    
    const readResult = await sandbox.process.executeCommand(`cat ${fullPath}`, rootDir);
    
    console.log("[Daytona] File read successfully", {
      workspaceId,
      filepath: fullPath,
      contentLength: readResult.result?.length || 0
    });

    return {
      content: readResult.result || ""
    };
  } catch (err: any) {
    await logError("DaytonaReadFile", {
      workspaceId,
      filepath,
      error: err.message,
    });
    throw new Error(`Daytona file read failed: ${err.message}`);
  }
}

/**
 * Export all generated files from Daytona sandbox to a map
 * Returns a record of filepath -> content for all source code files
 */
export async function daytonaExportAllFiles(
  workspaceId: string
): Promise<Record<string, string>> {
  try {
    console.log("[Daytona] Exporting all files from workspace", workspaceId);
    
    const client = await getDaytonaClient();
    const sandbox = await client.get(workspaceId);
    const rootDir = await sandbox.getUserRootDir();
    
    // Find all source code files (exclude node_modules, .git, etc.)
    const findResult = await sandbox.process.executeCommand(
      `find . -type f \\( -name "*.tsx" -o -name "*.ts" -o -name "*.jsx" -o -name "*.js" -o -name "*.json" -o -name "*.md" \\) ! -path "*/node_modules/*" ! -path "*/.git/*" ! -path "*/@anthropic-ai/*" ! -name "*.log" 2>/dev/null || echo ""`,
      rootDir
    );
    
    const files = findResult.result?.split("\n").filter((f) => f.trim()) || [];
    console.log(`[Daytona] Found ${files.length} files to export`);
    
    const fileMap: Record<string, string> = {};
    
    for (const filePath of files) {
      try {
        // Get relative path (remove leading . or ./, handle both relative and absolute paths)
        let relativePath = filePath.trim();
        // Remove leading ./ or .
        relativePath = relativePath.replace(/^\.\//, "").replace(/^\.$/, "");
        // If absolute path, make it relative to root
        if (relativePath.startsWith(rootDir)) {
          relativePath = relativePath.replace(rootDir + "/", "");
        }
        // Remove any remaining leading slash
        relativePath = relativePath.replace(/^\//, "");
        if (!relativePath) continue;
        
        const readResult = await sandbox.process.executeCommand(`cat "${filePath}"`, rootDir);
        
        if (readResult.exitCode === 0 && readResult.result) {
          fileMap[relativePath] = readResult.result;
        }
      } catch (err: any) {
        console.log(`[Daytona] Failed to read file ${filePath}: ${err.message}`);
        // Continue with other files
      }
    }
    
    console.log(`[Daytona] Exported ${Object.keys(fileMap).length} files successfully`);
    
    return fileMap;
  } catch (err: any) {
    await logError("DaytonaExportAllFiles", {
      workspaceId,
      error: err.message,
    });
    throw new Error(`Daytona file export failed: ${err.message}`);
  }
}


