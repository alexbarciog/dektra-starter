import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

async function exportProject(sandboxId: string, outputDir: string) {
  console.log(`📦 Exporting project from sandbox: ${sandboxId}\n`);

  if (!process.env.DAYTONA_API_KEY) {
    throw new Error("DAYTONA_API_KEY must be set");
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  try {
    // Get sandbox
    const sandboxes = await daytona.list();
    const sandbox = sandboxes.find((s: any) => s.id === sandboxId);

    if (!sandbox) {
      throw new Error(`Sandbox ${sandboxId} not found`);
    }

    console.log("✓ Connected to sandbox");

    const projectDir = "/tmp/website-project";

    // Get list of all source files
    console.log("\n1. Finding all project files...");
    const findResult = await sandbox.process.executeCommand(
      `find ${projectDir} -type f \\( -name "*.tsx" -o -name "*.ts" -o -name "*.json" -o -name "*.js" -o -name "*.jsx" \\) ! -path "*/node_modules/*"`,
      projectDir
    );

    const files = findResult.result?.split("\n").filter((f) => f.trim());

    if (!files || files.length === 0) {
      throw new Error("No files found in project");
    }

    console.log(`✓ Found ${files.length} files`);

    // Create output directory
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    console.log(`\n2. Downloading files to: ${outputDir}`);

    // Download each file
    for (const filePath of files) {
      const relativePath = filePath.replace(projectDir + "/", "");
      const localPath = path.join(outputDir, relativePath);

      // Create directory if needed
      const dir = path.dirname(localPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Read file content
      const catResult = await sandbox.process.executeCommand(
        `cat "${filePath}"`,
        projectDir
      );

      if (catResult.exitCode === 0 && catResult.result) {
        fs.writeFileSync(localPath, catResult.result);
        console.log(`  ✓ ${relativePath}`);
      } else {
        console.log(`  ✗ ${relativePath} (failed to read)`);
      }
    }

    console.log(`\n✨ Export complete!`);
    console.log(`\nFiles saved to: ${path.resolve(outputDir)}`);

    // Show summary
    console.log("\n📊 Project Summary:");
    console.log("===================");
    const tree = await sandbox.process.executeCommand(
      `cd ${projectDir} && find . -type f ! -path "./node_modules/*" | head -20`,
      projectDir
    );
    console.log(tree.result);

  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    throw error;
  }
}

// CLI usage
async function main() {
  const args = process.argv.slice(2);
  const sandboxId = args[0];
  const outputDir = args[1] || `./exported-projects/${sandboxId}`;

  if (!sandboxId) {
    console.log("Usage: npx tsx export-project.ts <sandboxId> [outputDir]");
    console.log("\nExample:");
    console.log("  npx tsx export-project.ts abc-123-def ./my-app");
    process.exit(1);
  }

  try {
    await exportProject(sandboxId, outputDir);
  } catch (error) {
    console.error("Failed to export project:", error);
    process.exit(1);
  }
}

main();
