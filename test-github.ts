/**
 * Quick test script for GitHub token and repo creation
 * Run: npx tsx test-github.ts
 */

import * as dotenv from "dotenv";
import * as path from "path";
import { Octokit } from "@octokit/rest";
import { resetOctokit, ensureProjectRepo } from "./agent/services/github";

// Load .env from root
const rootEnvPath = path.resolve(__dirname, ".env");
dotenv.config({ path: rootEnvPath });

console.log("🧪 Testing GitHub Token and Repo Creation\n");
console.log("=".repeat(60));

// 1. Check if token is loaded
const token = process.env.GITHUB_TOKEN;
const owner = process.env.GITHUB_OWNER;

console.log("\n📋 Configuration Check:");
console.log(`  GITHUB_TOKEN present: ${!!token ? "✅ Yes" : "❌ No"}`);
console.log(`  GITHUB_TOKEN length: ${token?.length || 0} chars`);
console.log(`  GITHUB_OWNER: ${owner || "❌ Not set"}`);

if (!token) {
  console.error("\n❌ GITHUB_TOKEN is missing from .env file!");
  process.exit(1);
}

if (!owner) {
  console.error("\n❌ GITHUB_OWNER is missing from .env file!");
  process.exit(1);
}

// 2. Test token authentication
console.log("\n🔐 Testing Token Authentication...");
const octokit = new Octokit({ auth: token });

(async () => {
  try {
    // Get authenticated user
    const { data: user } = await octokit.users.getAuthenticated();
    console.log(`  ✅ Authenticated as: ${user.login} (${user.name || "No name"})`);
    console.log(`  User ID: ${user.id}`);
    console.log(`  Type: ${user.type}`);
    
    // Check if token has repo scope
    console.log("\n🔍 Checking Repository Permissions...");
    try {
      // Try to list repos (requires repo scope)
      const { data: repos } = await octokit.repos.listForAuthenticatedUser({ per_page: 1 });
      console.log(`  ✅ Token has repo permissions (can access ${repos.length} repo(s))`);
    } catch (err: any) {
      console.error(`  ❌ Token may not have repo scope: ${err.message}`);
    }
    
  } catch (err: any) {
    console.error(`\n❌ Authentication failed: ${err.message}`);
    if (err.status === 401) {
      console.error("  The token is invalid or expired!");
    } else if (err.status === 403) {
      console.error("  The token doesn't have required permissions!");
    }
    process.exit(1);
  }

  // 3. Test repo creation via our service
  console.log("\n📦 Testing Repo Creation via ensureProjectRepo()...");
  
  // Reset cache first
  resetOctokit();
  
  const testUserId = "test-user";
  const testProjectId = `test-${Date.now()}`;
  
  console.log(`  Test User ID: ${testUserId}`);
  console.log(`  Test Project ID: ${testProjectId}`);
  
  try {
    const repoName = await ensureProjectRepo(testUserId, testProjectId);
    console.log(`  ✅ Repo created successfully: ${repoName}`);
    console.log(`  📍 Full name: ${owner}/${repoName}`);
    console.log(`  🔗 URL: https://github.com/${owner}/${repoName}`);
    
    // Verify repo exists
    try {
      const { data: repo } = await octokit.repos.get({ owner, repo: repoName });
      console.log(`  ✅ Verified: Repo exists on GitHub`);
      console.log(`     Description: ${repo.description || "(none)"}`);
      console.log(`     Private: ${repo.private ? "Yes" : "No"}`);
      console.log(`     Created: ${repo.created_at}`);
    } catch (verifyErr: any) {
      console.error(`  ⚠️  Warning: Could not verify repo: ${verifyErr.message}`);
    }
    
    console.log("\n✅ Test completed successfully!");
    console.log(`\n📝 Test repo created: ${owner}/${repoName}`);
    console.log(`   You can delete it manually if needed: https://github.com/${owner}/${repoName}/settings`);
    process.exit(0);
    
  } catch (err: any) {
    console.error(`\n❌ Repo creation failed: ${err.message}`);
    if (err.status === 401 || err.status === 403) {
      console.error("  Authentication/authorization error!");
    } else if (err.status === 422) {
      console.error("  Repository name conflict or invalid!");
    }
    console.error(`  Status: ${err.status}`);
    console.error(`  Error: ${err.message}`);
    process.exit(1);
  }
})();

