/**
 * Test script to verify environment variables are loaded correctly
 * Run with: npx tsx lovable-ui/scripts/test-env-loading.ts
 */

import * as dotenv from "dotenv";
import * as path from "path";

console.log("🧪 Testing Environment Variable Loading\n");

// Load from repo root
const rootEnvPath = path.resolve(__dirname, "../../.env");
console.log(`Loading from: ${rootEnvPath}`);
const rootResult = dotenv.config({ path: rootEnvPath });
console.log(`  Loaded: ${!rootResult.error}`);
if (rootResult.error) {
  console.log(`  Error: ${rootResult.error.message}`);
}

// Load from lovable-ui/.env.local
const localEnvPath = path.resolve(__dirname, "../.env.local");
console.log(`\nLoading from: ${localEnvPath}`);
const localResult = dotenv.config({ path: localEnvPath, override: true });
console.log(`  Loaded: ${!localResult.error}`);
if (localResult.error) {
  console.log(`  Error: ${localResult.error.message}`);
}

console.log("\n📋 Environment Variables:");
console.log(`  GITHUB_TOKEN: ${process.env.GITHUB_TOKEN ? `Present (${process.env.GITHUB_TOKEN.length} chars)` : "MISSING"}`);
console.log(`  DAYTONA_API_KEY: ${process.env.DAYTONA_API_KEY ? `Present (${process.env.DAYTONA_API_KEY.length} chars)` : "MISSING"}`);
console.log(`  DAYTONA_BASE_URL: ${process.env.DAYTONA_BASE_URL || "MISSING"}`);
console.log(`  ANTHROPIC_API_KEY: ${process.env.ANTHROPIC_API_KEY ? `Present (${process.env.ANTHROPIC_API_KEY.length} chars)` : "MISSING"}`);

// Test GitHub token
async function testGitHub() {
  if (process.env.GITHUB_TOKEN) {
    console.log("\n🔍 Testing GitHub Token...");
    try {
      const { Octokit } = await import("@octokit/rest");
      const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
      const user = await octokit.users.getAuthenticated();
      console.log(`  ✅ GitHub token valid! Authenticated as: ${user.data.login}`);
    } catch (err: any) {
      console.log(`  ❌ GitHub token invalid: ${err.message}`);
    }
  }
}

// Test Daytona token
async function testDaytona() {
  if (process.env.DAYTONA_API_KEY) {
    console.log("\n🔍 Testing Daytona Token...");
    try {
      const { Daytona } = await import("@daytonaio/sdk");
      const daytona = new Daytona({
        apiKey: process.env.DAYTONA_API_KEY,
        apiUrl: process.env.DAYTONA_API_URL || process.env.DAYTONA_BASE_URL || process.env.DAYTONA_URL || "https://app.daytona.io/api",
      });
      
      // Try to list sandboxes to test the API
      await daytona.list();
      console.log(`  ✅ Daytona token valid! Successfully connected to API.`);
    } catch (err: any) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        console.log(`  ⚠️  Daytona token authentication failed: ${err.message}`);
      } else {
        console.log(`  ❌ Daytona token check failed: ${err.message}`);
      }
    }
  }
}

async function main() {
  await testGitHub();
  await testDaytona();
  console.log("\n✅ Test complete!");
}

main().catch(console.error);

