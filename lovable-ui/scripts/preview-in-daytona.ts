import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

interface PreviewSession {
  sandboxId: string;
  tunnelUrl: string;
  projectDir: string;
  startTime: Date;
}

async function createExpoPreview(projectFiles: Record<string, string>, sessionId: string) {
  console.log("🚀 Creating Expo preview in Daytona...\n");

  if (!process.env.DAYTONA_API_KEY) {
    throw new Error("DAYTONA_API_KEY must be set");
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  let sandbox: any;

  try {
    // Step 1: Create sandbox
    console.log("1. Creating Daytona sandbox...");
    sandbox = await daytona.create({
      public: true,
      image: "node:20",
    });
    const sandboxId = sandbox.id;
    console.log(`✓ Sandbox created: ${sandboxId}`);

    const rootDir = await sandbox.getUserRootDir();
    const projectDir = `/tmp/expo-preview-${sessionId}`;

    // Step 2: Setup project directory
    console.log("\n2. Setting up project directory...");
    await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);
    console.log(`✓ Created: ${projectDir}`);

    // Step 3: Write all project files
    console.log("\n3. Writing project files...");
    for (const [filepath, content] of Object.entries(projectFiles)) {
      const fullPath = `${projectDir}/${filepath}`;
      const dir = path.dirname(filepath);

      // Create directory if needed
      if (dir !== ".") {
        await sandbox.process.executeCommand(
          `mkdir -p ${projectDir}/${dir}`,
          rootDir
        );
      }

      // Write file using heredoc to avoid escaping issues
      await sandbox.process.executeCommand(
        `cat > ${fullPath} << 'EOFMARKER'\n${content}\nEOFMARKER`,
        rootDir
      );
      console.log(`  ✓ ${filepath}`);
    }

    // Step 4: Install dependencies
    console.log("\n4. Installing dependencies...");
    const installResult = await sandbox.process.executeCommand(
      "npm install",
      projectDir,
      {},
      300000 // 5 minutes
    );

    if (installResult.exitCode !== 0) {
      console.error("Install failed:", installResult.result);
      throw new Error("Failed to install dependencies");
    }
    console.log("✓ Dependencies installed");

    // Step 5: Install ngrok globally (required for tunnel)
    console.log("\n5. Installing ngrok for tunneling...");
    await sandbox.process.executeCommand(
      "npm install -g @expo/ngrok@latest",
      rootDir,
      {},
      180000 // 3 minutes
    );
    console.log("✓ Ngrok installed");

    // Step 6: Start Expo with tunnel in background
    console.log("\n6. Starting Expo tunnel...");

    // Start Expo in background, tunnel mode will create exp:// URL
    const startCommand = `nohup npx expo start --tunnel > expo-tunnel.log 2>&1 &`;
    await sandbox.process.executeCommand(
      startCommand,
      projectDir,
      {
        CI: "1",
        EXPO_NO_TELEMETRY: "1",
      }
    );

    console.log("✓ Expo starting in background...");

    // Step 7: Wait and parse tunnel URL from logs
    console.log("\n7. Waiting for tunnel URL...");
    let tunnelUrl = "";
    let attempts = 0;
    const maxAttempts = 60; // 60 attempts * 3 seconds = ~3 minutes

    while (!tunnelUrl && attempts < maxAttempts) {
      attempts++;
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Show progress every 10 seconds
      if (attempts % 4 === 0) {
        console.log(`Attempt ${attempts}/${maxAttempts}...`);
      }

      // Try to get Metro bundler URL (port 8081) - this is most reliable
      try {
        const metroPreview = await sandbox.getPreviewLink(8081);
        
        if (metroPreview.url) {
          // Metro is ready! Now read logs ONCE to get the exp:// tunnel URL
          const logResult = await sandbox.process.executeCommand(
            "cat expo-tunnel.log",
            projectDir
          );

          const logs = logResult.result || "";
          
          // Parse tunnel URL from logs
          // Look for patterns like: exp://exp.host/@user/project or exp://u.expo.dev/...
          const expMatch = logs.match(/exp:\/\/[^\s\n]+/);
          if (expMatch) {
            tunnelUrl = expMatch[0];
            console.log(`✓ Found tunnel URL: ${tunnelUrl}`);
            break;
          }

          // Check for errors in logs
          if (logs.includes("Error") || logs.includes("CommandError")) {
            console.log("⚠️  Detected errors in log:");
            console.log(logs.substring(logs.length - 500)); // Last 500 chars
          }
        }
      } catch (e) {
        // Metro not ready yet, continue waiting
      }
    }

    if (!tunnelUrl) {
      // If tunnel URL not found, read full logs for debugging
      const fullLogs = await sandbox.process.executeCommand(
        "cat expo-tunnel.log",
        projectDir
      );
      console.error("\n❌ Could not find tunnel URL after waiting.");
      console.error("Full logs:");
      console.error(fullLogs.result);
      throw new Error("Tunnel URL not found in Expo output");
    }

    console.log("\n✨ SUCCESS! Preview is ready!");
    console.log("===========");
    console.log(`Sandbox ID: ${sandboxId}`);
    console.log(`Tunnel URL: ${tunnelUrl}`);
    console.log(`__TUNNEL_URL__ ${tunnelUrl}`);

    return {
      sandboxId,
      tunnelUrl,
      projectDir,
      startTime: new Date(),
    };
  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    if (sandbox) {
      console.log("Sandbox is still running for debugging.");
    }
    throw error;
  }
}

async function stopPreview(sandboxId: string) {
  console.log(`🛑 Stopping preview: ${sandboxId}`);

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY!,
  });

  try {
    await daytona.remove(sandboxId);
    console.log("✓ Preview stopped and resources cleaned up");
  } catch (error: any) {
    console.error("Error stopping preview:", error.message);
    throw error;
  }
}

async function getPreviewLogs(sandboxId: string, projectDir: string) {
  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY!,
  });

  try {
    const sandboxes = await daytona.list();
    const sandbox = sandboxes.find((s: any) => s.id === sandboxId);

    if (!sandbox) {
      throw new Error("Preview session not found");
    }

    const logResult = await sandbox.process.executeCommand(
      "tail -50 expo-tunnel.log",
      projectDir
    );

    return logResult.result || "";
  } catch (error: any) {
    console.error("Error getting logs:", error.message);
    throw error;
  }
}

// Export for use in API routes
export { createExpoPreview, stopPreview, getPreviewLogs };
export type { PreviewSession };

// CLI usage
async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (command === "stop" && args[1]) {
    await stopPreview(args[1]);
  } else if (command === "logs" && args[1] && args[2]) {
    const logs = await getPreviewLogs(args[1], args[2]);
    console.log(logs);
  } else {
    console.log("Usage:");
    console.log("  Stop preview: npx tsx preview-in-daytona.ts stop <sandboxId>");
    console.log("  Get logs: npx tsx preview-in-daytona.ts logs <sandboxId> <projectDir>");
  }
}

if (require.main === module) {
  main().catch(console.error);
}
