import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

async function generateAndSaveLocally(prompt?: string) {
  console.log("🚀 Starting generation with local save...\n");

  if (!process.env.DAYTONA_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    console.error("ERROR: DAYTONA_API_KEY and ANTHROPIC_API_KEY must be set");
    process.exit(1);
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  let sandbox: any;
  let sandboxId: string;

  try {
    // Step 1: Create sandbox and generate code (using existing script logic)
    console.log("1. Creating Daytona sandbox...");
    sandbox = await daytona.create({
      public: true,
      image: "node:20",
    });
    sandboxId = sandbox.id;
    console.log(`✓ Sandbox created: ${sandboxId}`);

    const rootDir = await sandbox.getUserRootDir();
    const projectDir = `/tmp/website-project`;

    // Setup and run generation (simplified version)
    console.log("\n2. Setting up project...");
    await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);

    console.log("\n3. Installing Claude Code SDK...");
    await sandbox.process.executeCommand("npm init -y", projectDir);
    await sandbox.process.executeCommand(
      "npm install @anthropic-ai/claude-code@latest",
      projectDir,
      undefined,
      180000
    );

    console.log("\n4. Running Claude Code generation...");
    const userPrompt = prompt || "Create a simple React Native todo app";

    const strongPrompt = `Create a React Native mobile app using Expo.

User Request: ${userPrompt}

REQUIREMENTS:
1. Run "npx create-expo-app@latest . --template blank-typescript"
2. Use React Native components only (View, Text, TouchableOpacity, etc)
3. Style with StyleSheet.create()
4. Make it functional and production-ready`;

    const escapedPrompt = strongPrompt
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\$/g, '\\$')
      .replace(/`/g, '\\`');

    const genResult = await sandbox.process.executeCommand(
      `cd ${projectDir} && ANTHROPIC_API_KEY="${process.env.ANTHROPIC_API_KEY}" node node_modules/@anthropic-ai/claude-code/cli.js "${escapedPrompt}" --dangerously-skip-permissions`,
      rootDir,
      {},
      600000 // 10 minutes
    );

    if (genResult.exitCode !== 0) {
      console.error("Generation failed:", genResult.result);
      throw new Error("Generation failed");
    }

    console.log("\n✓ Generation complete!");

    // Step 2: Download generated files to local project
    console.log("\n5. Downloading generated files to local project...");

    // Create local directory for generated projects
    const localOutputDir = path.join(__dirname, "../generated-apps", sandboxId);
    fs.mkdirSync(localOutputDir, { recursive: true });

    // Get list of generated files (exclude node_modules)
    const findResult = await sandbox.process.executeCommand(
      `find ${projectDir} -type f \\( -name "*.tsx" -o -name "*.ts" -o -name "*.json" -o -name "*.js" \\) ! -path "*/node_modules/*" ! -path "*/@anthropic-ai/*"`,
      projectDir
    );

    const files = findResult.result?.split("\n").filter((f) => f.trim()) || [];
    console.log(`Found ${files.length} files to download`);

    // Download each file
    for (const filePath of files) {
      const relativePath = filePath.replace(projectDir + "/", "");
      const localPath = path.join(localOutputDir, relativePath);

      // Create directory if needed
      const dir = path.dirname(localPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Read file content from sandbox
      const catResult = await sandbox.process.executeCommand(
        `cat "${filePath}"`,
        projectDir
      );

      if (catResult.exitCode === 0 && catResult.result) {
        fs.writeFileSync(localPath, catResult.result);
        console.log(`  ✓ ${relativePath}`);
      }
    }

    console.log(`\n✨ SUCCESS!`);
    console.log(`\n📁 Generated code saved to:`);
    console.log(`   ${path.resolve(localOutputDir)}`);
    console.log(`\nSandbox ID: ${sandboxId}`);
    console.log(`Project files: ${files.length}`);

    // Optional: Keep sandbox running for preview, or remove it
    console.log(`\nSandbox is still running for preview.`);
    console.log(`To remove it: npx tsx scripts/remove-sandbox.ts ${sandboxId}`);

    return {
      success: true,
      sandboxId,
      localPath: localOutputDir,
      fileCount: files.length,
    };

  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    throw error;
  }
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  const prompt = args.join(" ") || "Create a simple todo list app";

  console.log(`📝 Prompt: ${prompt}\n`);

  try {
    await generateAndSaveLocally(prompt);
  } catch (error) {
    console.error("Failed:", error);
    process.exit(1);
  }
}

main();
