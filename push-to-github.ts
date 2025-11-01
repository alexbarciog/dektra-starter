/**
 * Script to create a GitHub repository and push the entire dektra-starter codebase
 */
import * as dotenv from "dotenv";
import { execSync } from "child_process";
import { Octokit } from "@octokit/rest";
import * as path from "path";
import * as fs from "fs";

// Load environment variables
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  console.log("⚠️  No .env file found. Please create one with GITHUB_TOKEN and GITHUB_OWNER");
}

async function createAndPushRepo() {
  console.log("🚀 Starting GitHub repository creation and push...\n");

  // Check required environment variables
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_OWNER || process.env.GITHUB_USERNAME;

  if (!token) {
    console.error("❌ Error: GITHUB_TOKEN is required in .env file");
    console.error("   Please add: GITHUB_TOKEN=your_token_here");
    process.exit(1);
  }

  if (!owner) {
    console.error("❌ Error: GITHUB_OWNER is required in .env file");
    console.error("   Please add: GITHUB_OWNER=your_username_or_org");
    process.exit(1);
  }

  const repoName = "dektra-starter";

  try {
    // Initialize Octokit
    const octokit = new Octokit({ auth: token });

    // Check if repository already exists
    console.log(`📋 Checking if repository ${owner}/${repoName} exists...`);
    try {
      await octokit.repos.get({ owner, repo: repoName });
      console.log(`✓ Repository ${owner}/${repoName} already exists`);
      console.log("   Using existing repository...\n");
    } catch (err: any) {
      if (err.status === 404) {
        // Repository doesn't exist, create it
        console.log(`📦 Creating new repository: ${owner}/${repoName}...`);
        await octokit.repos.createForAuthenticatedUser({
          name: repoName,
          description: "Dektra Starter - AI-powered application builder with Daytona integration",
          private: false, // Set to true if you want a private repo
          auto_init: false, // We'll push our own files
        });
        console.log(`✓ Repository ${owner}/${repoName} created successfully\n`);
      } else {
        throw err;
      }
    }

    // Stage all files
    console.log("📝 Staging all files...");
    execSync("git add .", { stdio: "inherit" });
    console.log("✓ Files staged\n");

    // Check if there are any changes to commit
    try {
      execSync("git diff --cached --quiet", { stdio: "pipe" });
      console.log("ℹ️  No changes to commit (everything is already committed)");
    } catch (e) {
      // There are changes, commit them
      console.log("💾 Committing changes...");
      const commitMessage = process.env.GIT_COMMIT_MESSAGE || "Initial commit: dektra-starter";
      execSync(`git commit -m "${commitMessage}"`, { stdio: "inherit" });
      console.log("✓ Changes committed\n");
    }

    // Check if remote already exists
    console.log("🔗 Setting up remote...");
    try {
      execSync(`git remote get-url origin`, { stdio: "pipe" });
      console.log("   Remote 'origin' already exists, updating...");
      execSync(`git remote set-url origin https://github.com/${owner}/${repoName}.git`, { stdio: "inherit" });
    } catch (e) {
      console.log("   Adding remote 'origin'...");
      execSync(`git remote add origin https://github.com/${owner}/${repoName}.git`, { stdio: "inherit" });
    }
    console.log("✓ Remote configured\n");

    // Get current branch name
    let branchName = "main";
    try {
      branchName = execSync("git branch --show-current", { encoding: "utf-8" }).trim() || "main";
    } catch (e) {
      // Use main as default
      branchName = "main";
    }

    // Push to GitHub
    console.log(`📤 Pushing to ${owner}/${repoName} (branch: ${branchName})...`);
    execSync(`git push -u origin ${branchName}`, { stdio: "inherit" });
    console.log("\n✓ Successfully pushed to GitHub!\n");
    console.log(`🌐 Repository URL: https://github.com/${owner}/${repoName}`);

  } catch (err: any) {
    console.error("\n❌ Error:", err.message);
    if (err.status === 401 || err.status === 403) {
      console.error("\n   Authentication failed. Please check:");
      console.error("   - Your GITHUB_TOKEN is valid");
      console.error("   - Your token has 'repo' scope permissions");
    }
    process.exit(1);
  }
}

createAndPushRepo();

