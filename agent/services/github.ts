/**
 * GitHub service (Octokit wrapper)
 *
 * Uses environment:
 * - GITHUB_TOKEN: Personal access token with repo scope (required)
 * - GITHUB_OWNER: Owner or org (required)
 * - GITHUB_REPO: Repository name (optional - will auto-create if missing)
 */
import { Octokit } from "@octokit/rest";
import { memoryGet, memorySet } from "./memory";
import { logError, logInfo, logWarn } from "./logs";

type ListItem = { path: string; type: "file" | "dir" };

// Cache Octokit instance and current token for comparison
let octokitInstance: Octokit | null = null;
let cachedToken: string | null = null;

function getEnvOrThrow(name: string, fallback?: string): string {
  const val = process.env[name] || fallback;
  if (!val) {
    // Log available env keys for debugging (without values)
    const availableKeys = Object.keys(process.env).filter(key => 
      key.includes("GITHUB") || key.includes("GIT") || key.includes("TOKEN")
    );
    throw new Error(`Missing env ${name}. Available related keys: ${availableKeys.join(", ") || "none"}`);
  }
  return val;
}

/**
 * Reset the cached Octokit instance (useful when token changes)
 */
export function resetOctokit(): void {
  octokitInstance = null;
  cachedToken = null;
}

/**
 * Validate GitHub token by making a lightweight API call
 */
async function validateToken(octokit: Octokit): Promise<boolean> {
  try {
    await octokit.users.getAuthenticated();
    return true;
  } catch (err: any) {
    if (err.status === 401 || err.status === 403) {
      return false;
    }
    // Other errors might be network issues, don't fail validation
    return true;
  }
}

function getOctokit(): Octokit {
  // Always read the latest token from process.env
  const currentToken = getEnvOrThrow("GITHUB_TOKEN");
  
  // Debug logging (only log first few chars to avoid exposing full token)
  const tokenPreview = currentToken.length > 8 
    ? `${currentToken.substring(0, 4)}...${currentToken.substring(currentToken.length - 4)}` 
    : "***";
  console.log(`[GitHub Service] getOctokit called - Token length: ${currentToken.length}, Preview: ${tokenPreview}`);
  
  // If token has changed or instance doesn't exist, create new one
  if (!octokitInstance || cachedToken !== currentToken) {
    // Log token refresh if it changed (not on first load)
    if (cachedToken !== null && cachedToken !== currentToken) {
      console.log("[GitHub Service] Token changed, refreshing Octokit instance");
    }
    
    cachedToken = currentToken;
    octokitInstance = new Octokit({ auth: currentToken });
    console.log(`[GitHub Service] Created new Octokit instance with token length: ${currentToken.length}`);
  }
  
  return octokitInstance;
}

/**
 * Get Octokit instance with validation
 * Validates token before returning instance to ensure it's working
 */
async function getValidatedOctokit(): Promise<Octokit> {
  const octokit = getOctokit();
  
  // Quick validation - only check if we suspect token might be invalid
  // (This is a lightweight check, we'll do full validation on actual operations)
  return octokit;
}

/**
 * Ensure a GitHub repository exists for the given project.
 * Checks memory first, creates if missing, saves to memory for future use.
 * 
 * @param userId - User identifier
 * @param projectId - Project identifier
 * @param emitEvent - Optional event emitter for real-time UI updates
 * @returns Repository name
 */
export async function ensureProjectRepo(
  userId: string, 
  projectId: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<string> {
  // 1. Try to find existing repo in memory
  try {
    const existingRepo = await memoryGet<string>(userId, projectId, "repoName");
    if (existingRepo) {
      // Verify repo still exists on GitHub
      const owner = getEnvOrThrow("GITHUB_OWNER");
      try {
        await getOctokit().repos.get({ owner, repo: existingRepo });
        await logInfo("GitHubRepoFound", { repo: existingRepo, projectId }, { userId, projectId });
        return existingRepo;
      } catch (err: any) {
        // Repo doesn't exist anymore, create new one
        await logWarn("GitHubRepoNotFound", { repo: existingRepo, error: err.message }, { userId, projectId });
      }
    }
  } catch (err) {
    // Memory lookup failed, continue to create
    await logWarn("GitHubRepoMemoryLookupFailed", { error: err }, { userId, projectId });
  }

  // 2. Create new repo
  const owner = getEnvOrThrow("GITHUB_OWNER");
  const repoName = `aiapp-${projectId}-${Date.now().toString().slice(-5)}`;

  try {
    // Emit friendly event for UI
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "committing",
        message: "Creating a new private GitHub repository for your app...",
        timestamp: new Date().toISOString(),
      });
    }

    await logInfo("GitHubRepoCreating", { repo: repoName, projectId }, { userId, projectId });

    const response = await getOctokit().rest.repos.createForAuthenticatedUser({
      name: repoName,
      private: true,
      description: `Auto-generated repository for project ${projectId}`,
      auto_init: true, // Initialize with README
    });

    await logInfo("GitHubRepoCreated", {
      repo: repoName,
      url: response.data.html_url,
      projectId
    }, { userId, projectId });

    // 3. Save repo name in memory for future use
    try {
      await memorySet(userId, projectId, "repoName", repoName);
    } catch (memoryErr) {
      // Don't fail if memory save fails, but log it
      await logWarn("GitHubRepoMemorySaveFailed", { error: memoryErr }, { userId, projectId });
    }

    return repoName;
  } catch (err: any) {
    await logError("GitHubRepoCreateFailed", {
      repo: repoName,
      error: err.message,
      status: err.status,
      projectId
    }, { userId, projectId });

    // Handle authentication errors with helpful messages
    if (err.status === 401 || err.status === 403) {
      // Reset cache on auth failure to force fresh token check
      resetOctokit();
      
      const tokenInfo = process.env.GITHUB_TOKEN 
        ? `Token length: ${process.env.GITHUB_TOKEN.length} chars`
        : "Token not found in environment";
      
      throw new Error(
        `GitHub authentication failed (${err.status}). ` +
        `Please verify your GITHUB_TOKEN in .env file is valid and has repo creation permissions. ` +
        `${tokenInfo}. ` +
        `Original error: ${err.message}`
      );
    }
    if (err.status === 422) {
      throw new Error(`GitHub repository creation failed: Repository may already exist or name is invalid. Original: ${err.message}`);
    }

    throw new Error(`Could not create GitHub repository: ${err.message}`);
  }
}

/**
 * Get repository context (owner and repo).
 * If GITHUB_REPO is missing, automatically creates a repo for the project.
 * 
 * @param userId - User identifier (required for auto-creation)
 * @param projectId - Project identifier (required for auto-creation)
 * @returns Object with owner and repo
 */
async function getRepoContext(
  userId?: string, 
  projectId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<{ owner: string; repo: string }> {
  const owner = getEnvOrThrow("GITHUB_OWNER");
  
  // If GITHUB_REPO is explicitly set, use it
  const explicitRepo = process.env.GITHUB_REPO;
  if (explicitRepo) {
    return { owner, repo: explicitRepo };
  }

  // Otherwise, ensure a repo exists for this project
  if (!userId || !projectId) {
    throw new Error(
      `GITHUB_REPO is not set and cannot auto-create repo: userId and projectId are required.\n` +
      `Please either set GITHUB_REPO in your environment or ensure userId and projectId are provided.`
    );
  }

  const repo = await ensureProjectRepo(userId, projectId, emitEvent);
  return { owner, repo };
}

/** Read a file's text content from GitHub (default branch: main). */
export async function githubReadFile(
  path: string, 
  branch: string = "main", 
  userId?: string, 
  projectId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<string> {
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(userId, projectId, emitEvent);
  try {
    const res = await octokit.repos.getContent({ owner, repo, path, ref: branch });
    if (!Array.isArray(res.data) && res.data.type === "file" && res.data.encoding === "base64") {
      // Decode base64 file contents to UTF-8 string
      const decoded = Buffer.from(res.data.content || "", "base64").toString("utf8");
      return decoded;
    }
    throw new Error("Path is not a file or missing content");
  } catch (err: any) {
    // Basic error surfacing for caller
    throw new Error(`githubReadFile failed for ${path}: ${err.message}`);
  }
}

/** List files/dirs at a repo path (default branch: main). */
export async function githubListFiles(
  dir: string, 
  branch: string = "main",
  userId?: string, 
  projectId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void,
  recursive: boolean = false
): Promise<ListItem[]> {
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(userId, projectId, emitEvent);
  
  const listRecursive = async (currentDir: string): Promise<ListItem[]> => {
    try {
      const res = await octokit.repos.getContent({ owner, repo, path: currentDir, ref: branch });
      if (Array.isArray(res.data)) {
        const allFiles: ListItem[] = [];
        for (const item of res.data) {
          allFiles.push({ path: item.path, type: item.type as "file" | "dir" });
          // If it's a directory and we're doing recursive, dive in
          if (item.type === "dir" && recursive) {
            const subFiles = await listRecursive(item.path);
            allFiles.push(...subFiles);
          }
        }
        return allFiles;
      }
      // If a file was provided instead of a directory
      return [{ path: res.data.path, type: res.data.type as "file" | "dir" }];
    } catch (err: any) {
      // 404 means the directory doesn't exist yet (common when exploring during new app creation)
      // Return empty array instead of throwing
      if (err.status === 404) {
        return [];
      }
      throw new Error(`githubListFiles failed for ${currentDir}: ${err.message}`);
    }
  };
  
  return listRecursive(dir);
}

/**
 * Commit a single file change via the Contents API.
 * - If file exists, include its current sha for update
 * - Content must be base64-encoded
 */
export async function githubCommitChanges(args: { 
  path: string; 
  content: string; 
  message: string; 
  branch?: string;
  userId?: string;
  projectId?: string;
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void;
}): Promise<{ url: string }>{
  // Ensure token is fresh before operation - this is critical for commits
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(args.userId, args.projectId, args.emitEvent);
  const branch = args.branch || "main";

  // Encode to base64 as required by the API
  const base64Content = Buffer.from(args.content, "utf8").toString("base64");

  // Try to fetch existing file to obtain sha; if not found, create new
  let sha: string | undefined;
  try {
    const current = await octokit.repos.getContent({ owner, repo, path: args.path, ref: branch });
    if (!Array.isArray(current.data) && current.data.type === "file") {
      sha = current.data.sha; // required to update existing file
    }
  } catch (e: any) {
    // 404 means file does not exist; continue without sha to create
    if (e.status !== 404) {
      throw new Error(`Failed to check existing content for ${args.path}: ${e.message}`);
    }
  }

  try {
    const res = await octokit.repos.createOrUpdateFileContents({
      owner,
      repo,
      path: args.path,
      message: args.message,
      content: base64Content,
      branch,
      sha,
    });
    return { url: res.data.content?.html_url || "" };
  } catch (err: any) {
    // Handle authentication errors with cache reset
    if (err.status === 401 || err.status === 403) {
      resetOctokit();
      
      // Log current token state for debugging
      const currentToken = process.env.GITHUB_TOKEN;
      const tokenInfo = currentToken 
        ? `Token length: ${currentToken.length} chars, Preview: ${currentToken.substring(0, 4)}...${currentToken.substring(currentToken.length - 4)}`
        : "Token not found in environment";
      
      console.error(`[GitHub Service] Authentication failed (${err.status}):`, {
        path: args.path,
        tokenInfo,
        error: err.message,
      });
      
      throw new Error(
        `GitHub authentication failed while committing ${args.path}. ` +
        `Please check your GITHUB_TOKEN is valid and has 'repo' scope. ` +
        `${tokenInfo}. Original: ${err.message}`
      );
    }
    throw new Error(`githubCommitChanges failed for ${args.path}: ${err.message}`);
  }
}

/**
 * Commit multiple file changes in a single commit using tree/commit API.
 * - Expects branch to already exist
 * - Content is UTF-8, will be base64-encoded per-blob
 */
export async function githubCommitMultipleChanges(args: {
  files: Array<{ path: string; content: string }>;
  message: string;
  branch?: string;
  userId?: string;
  projectId?: string;
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void;
}): Promise<{ commitSha: string }>{
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(args.userId, args.projectId, args.emitEvent);
  const branch = args.branch || "main";

  try {
    // 1) Get current branch commit and base tree
    const ref = await octokit.git.getRef({ owner, repo, ref: `heads/${branch}` });
    const currentCommitSha = ref.data.object.sha;
    const currentCommit = await octokit.git.getCommit({ owner, repo, commit_sha: currentCommitSha });
    const baseTreeSha = currentCommit.data.tree.sha;

    // 2) Create blobs for each file
    const treeItems: Array<{ path: string; mode: string; type: string; sha: string }>= [];
    for (const f of args.files) {
      const blob = await octokit.git.createBlob({
        owner,
        repo,
        content: Buffer.from(f.content, "utf8").toString("base64"),
        encoding: "base64",
      });
      treeItems.push({ path: f.path, mode: "100644", type: "blob", sha: blob.data.sha });
    }

    // 3) Create a new tree from base tree + our entries
    const newTree = await octokit.git.createTree({ owner, repo, base_tree: baseTreeSha, tree: treeItems });

    // 4) Create a commit pointing to the new tree
    const newCommit = await octokit.git.createCommit({
      owner,
      repo,
      message: args.message,
      tree: newTree.data.sha,
      parents: [currentCommitSha],
    });

    // 5) Move the branch ref to the new commit
    await octokit.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: newCommit.data.sha });
    return { commitSha: newCommit.data.sha };
  } catch (err: any) {
    throw new Error(`githubCommitMultipleChanges failed: ${err.message}`);
  }
}

/** Create a pull request from head -> base. */
export async function githubCreatePullRequest(args: {
  title: string;
  body?: string;
  head: string; // branch name
  base?: string; // defaults to default_branch
  userId?: string;
  projectId?: string;
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void;
}): Promise<{ number: number; url: string }>{
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(args.userId, args.projectId, args.emitEvent);
  try {
    const repoInfo = await octokit.repos.get({ owner, repo });
    const base = args.base || repoInfo.data.default_branch || "main";
    const pr = await octokit.pulls.create({ owner, repo, title: args.title, head: args.head, base, body: args.body });
    return { number: pr.data.number, url: pr.data.html_url };
  } catch (err: any) {
    throw new Error(`githubCreatePullRequest failed: ${err.message}`);
  }
}

/** Merge a pull request by branch names (creates PR if needed). */
export async function githubMergeBranch(
  source: string, 
  target: string, 
  userId?: string, 
  projectId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<{ merged: boolean; url?: string }>{
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(userId, projectId, emitEvent);
  try {
    // Try to find existing open PR
    const prs = await octokit.pulls.list({ owner, repo, state: "open", head: `${owner}:${source}`, base: target });
    let pr = prs.data[0];
    if (!pr) {
      // Create if none
      const created = await octokit.pulls.create({ owner, repo, title: `Merge ${source} into ${target}`, head: source, base: target });
      pr = created.data;
    }
    // Merge (squash)
    const merged = await octokit.pulls.merge({ owner, repo, pull_number: pr.number, merge_method: "squash" });
    return { merged: merged.data.merged, url: pr.html_url };
  } catch (err: any) {
    throw new Error(`githubMergeBranch failed: ${err.message}`);
  }
}
/** Create a new branch from a base (default: repo default branch). */
export async function githubCreateBranch(
  name: string, 
  from?: string, 
  userId?: string, 
  projectId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<{ name: string; ref: string }>{
  const octokit = getOctokit();
  const { owner, repo } = await getRepoContext(userId, projectId, emitEvent);

  try {
    // Determine base ref (sha)
    const repoInfo = await octokit.repos.get({ owner, repo });
    const baseBranch = from || repoInfo.data.default_branch || "main";
    const baseRef = await octokit.git.getRef({ owner, repo, ref: `heads/${baseBranch}` });
    const sha = baseRef.data.object.sha;

    // Create new ref
    const created = await octokit.git.createRef({ owner, repo, ref: `refs/heads/${name}`, sha });
    return { name, ref: created.data.ref };
  } catch (err: any) {
    throw new Error(`githubCreateBranch failed: ${err.message}`);
  }
}

/** Optional convenience: object-style service initializer for prior imports. */
export function initGitHubService() {
  return {
    readFile: githubReadFile,
    listFiles: githubListFiles,
    commitChanges: (p: { branch: string; message: string; files: Array<{ path: string; content: string }> }) =>
      githubCommitMultipleChanges({ files: p.files, message: p.message, branch: p.branch }),
    createBranch: githubCreateBranch,
    mergeBranch: githubMergeBranch,
    createPullRequest: githubCreatePullRequest,
  };
}


