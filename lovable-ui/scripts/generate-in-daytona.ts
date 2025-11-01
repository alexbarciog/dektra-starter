import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

async function generateWebsiteInDaytona(
  sandboxIdArg?: string,
  prompt?: string
) {
  console.log("🚀 Starting website generation in Daytona sandbox...\n");

  if (!process.env.DAYTONA_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    console.error("ERROR: DAYTONA_API_KEY and ANTHROPIC_API_KEY must be set");
    process.exit(1);
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  let sandbox;
  let sandboxId = sandboxIdArg;

  try {
    // Step 1: Create or get sandbox
    if (sandboxId) {
      console.log(`1. Using existing sandbox: ${sandboxId}`);
      // Get existing sandbox
      const sandboxes = await daytona.list();
      sandbox = sandboxes.find((s: any) => s.id === sandboxId);
      if (!sandbox) {
        throw new Error(`Sandbox ${sandboxId} not found`);
      }
      console.log(`✓ Connected to sandbox: ${sandbox.id}`);
    } else {
      console.log("1. Creating new Daytona sandbox...");
      sandbox = await daytona.create({
        public: true,
        image: "node:20",
      });
      sandboxId = sandbox.id;
      console.log(`✓ Sandbox created: ${sandboxId}`);
    }

    // Get the root directory
    const rootDir = await sandbox.getUserRootDir();
    console.log(`✓ Working directory: ${rootDir}`);

    // Step 2: Create project directory in /tmp (accessible by all users)
    console.log("\n2. Setting up project directory...");
    const projectDir = `/tmp/website-project`;
    await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);
    console.log(`✓ Created project directory: ${projectDir}`);

    // Step 3: Initialize npm project
    console.log("\n3. Initializing npm project...");
    await sandbox.process.executeCommand("npm init -y", projectDir);
    console.log("✓ Package.json created");

    // Step 4: Install Claude Code SDK locally in project
    console.log("\n4. Installing Claude Code SDK locally...");
    const installResult = await sandbox.process.executeCommand(
      "npm install @anthropic-ai/claude-code@latest",
      projectDir,
      undefined,
      180000 // 3 minute timeout
    );

    if (installResult.exitCode !== 0) {
      console.error("Installation failed:", installResult.result);
      throw new Error("Failed to install Claude Code SDK");
    }
    console.log("✓ Claude Code SDK installed");

    // Verify installation
    console.log("\n5. Verifying installation...");
    const checkInstall = await sandbox.process.executeCommand(
      "ls -la node_modules/@anthropic-ai/claude-code && echo '---' && cat node_modules/@anthropic-ai/claude-code/package.json",
      projectDir
    );
    console.log("Installation check:", checkInstall.result);

    // Step 6: Create a non-root user to run Claude Code (avoids root restriction)
    console.log("\n6. Creating non-root user for Claude Code...");

    await sandbox.process.executeCommand(
      `useradd -m -s /bin/bash claudeuser || echo 'User may already exist'`,
      rootDir
    );

    // Give claudeuser ownership of the project directory
    await sandbox.process.executeCommand(
      `chown -R claudeuser:claudeuser ${projectDir}`,
      rootDir
    );

    console.log("✓ Non-root user created");

    // Step 7: Run Claude Code CLI as non-root user with strong Expo prompt
    console.log("\n7. Running Claude Code generation...");

    const userPrompt = prompt || "Create a simple mobile app";
    const strongPrompt = `Create a React Native app using Expo. Keep it SIMPLE and FAST.

User Request: ${userPrompt}

REQUIREMENTS:
1. Run "npx create-expo-app@latest . --template blank-typescript"
2. Edit ONLY App.tsx - keep it simple, single file
3. Use basic React Native components: View, Text, TouchableOpacity, ScrollView, TextInput, StyleSheet
4. Import from 'react-native' only
5. Use TypeScript
6. Style with StyleSheet.create()
7. Make it functional and complete
8. DO NOT create extra files, DO NOT add complex navigation, DO NOT use external packages
9. Keep the code under 150 lines

IMPORTANT: Be FAST. Just edit App.tsx to match the user's request. No complex features unless explicitly asked.`;

    console.log(`User Prompt: "${userPrompt}"`);
    console.log("\nThis may take several minutes...\n");

    // Write prompt to a file to avoid shell escaping issues
    const promptFile = `${projectDir}/prompt.txt`;
    await sandbox.process.executeCommand(
      `cat > ${promptFile} << 'PROMPT_EOF'
${strongPrompt}
PROMPT_EOF`,
      rootDir
    );

    console.log("✓ Prompt saved to file");

    // Run Claude Code as non-root user with auto-approval
    // Read prompt from file instead of passing as argument
    console.log("Starting Claude Code CLI (this may take 5-10 minutes)...");

    let genResult;
    try {
      genResult = await sandbox.process.executeCommand(
        `su - claudeuser -c 'cd ${projectDir} && ANTHROPIC_API_KEY="${process.env.ANTHROPIC_API_KEY}" timeout 900 node node_modules/@anthropic-ai/claude-code/cli.js "$(cat prompt.txt)" --dangerously-skip-permissions'`,
        rootDir,
        {},
        900000 // 15 minute timeout (increased from 10)
      );
    } catch (error: any) {
      if (error.message.includes("504") || error.message.includes("timeout")) {
        console.error("\n⚠️  Generation timed out. This can happen with complex requests.");
        console.error("The sandbox is still running. Checking if any code was generated...");

        // Check if App.tsx was created despite timeout
        const checkApp = await sandbox.process.executeCommand(
          `test -f ${projectDir}/App.tsx && echo "exists" || echo "missing"`,
          rootDir
        );

        if (checkApp.result?.includes("exists")) {
          console.log("✓ App.tsx was generated before timeout!");
          genResult = { exitCode: 0, result: "Completed with timeout but app exists" };
        } else {
          throw new Error("Generation timed out and no code was created. Try a simpler prompt.");
        }
      } else {
        throw error;
      }
    }

    console.log("\nGeneration output:");
    console.log(genResult.result);

    if (genResult.exitCode !== 0) {
      throw new Error("Generation failed");
    }

    // Step 8: Check generated files
    console.log("\n8. Checking generated files...");
    const filesResult = await sandbox.process.executeCommand(
      "ls -la",
      projectDir
    );
    console.log(filesResult.result);

    // Step 9: Check what type of app was generated
    const hasExpo = await sandbox.process.executeCommand(
      "test -f package.json && grep -q expo package.json && echo yes || echo no",
      projectDir
    );

    const hasNextJS = await sandbox.process.executeCommand(
      "test -f package.json && grep -q next package.json && echo yes || echo no",
      projectDir
    );

    const hasStaticHTML = await sandbox.process.executeCommand(
      "test -f index.html && echo yes || echo no",
      projectDir
    );

    if (hasExpo.result?.trim() === "yes") {
      console.log("\n9. Detected Expo/React Native app...");
      console.log("Installing dependencies...");

      const npmInstall = await sandbox.process.executeCommand(
        "npm install",
        projectDir,
        undefined,
        300000 // 5 minute timeout
      );

      if (npmInstall.exitCode !== 0) {
        console.log("Warning: npm install had issues:", npmInstall.result);
      } else {
        console.log("✓ Dependencies installed");
      }

      console.log("\n10. Installing web and tunnel dependencies...");

      // Install ngrok globally (required for tunnel mode)
      const ngrokInstall = await sandbox.process.executeCommand(
        "npm install -g @expo/ngrok@latest",
        projectDir,
        undefined,
        180000 // 3 minutes
      );

      if (ngrokInstall.exitCode !== 0) {
        console.log("Warning: ngrok install had issues:", ngrokInstall.result);
      } else {
        console.log("✓ Ngrok installed");
      }

      // Install React Native Web dependencies (required for web preview)
      console.log("Installing React Native Web...");
      const webDepsInstall = await sandbox.process.executeCommand(
        "npx expo install react-dom react-native-web",
        projectDir,
        undefined,
        180000 // 3 minutes
      );

      if (webDepsInstall.exitCode !== 0) {
        console.log("Warning: Web deps install had issues:", webDepsInstall.result);
      } else {
        console.log("✓ React Native Web installed");
      }

      console.log("\n11. Starting Expo with tunnel and web support...");
      console.log("This will create exp:// URL for mobile and web preview...");

      // Start Expo dev server with tunnel mode and web
      const expoStartCommand = `nohup npx expo start --tunnel --web > expo-server.log 2>&1 &`;

      await sandbox.process.executeCommand(
        expoStartCommand,
        projectDir,
        {
          CI: "1", // Non-interactive mode
          EXPO_NO_TELEMETRY: "1",
        }
      );

      console.log("✓ Expo starting in background");

      // Wait for Expo to be ready using port checks (more efficient than log polling)
      console.log("\n12. Waiting for Expo URLs (this may take 1-2 minutes)...");
      let tunnelUrl = "";
      let webUrl = "";
      let attempts = 0;
      const maxAttempts = 60; // 60 attempts * 3 seconds = ~3 minutes

      while ((!tunnelUrl || !webUrl) && attempts < maxAttempts) {
        attempts++;
        await new Promise((resolve) => setTimeout(resolve, 3000));

        // Show progress every 10 seconds
        if (attempts % 4 === 0) {
          console.log(`Still waiting... (${attempts * 3} seconds elapsed)`);
          console.log(`Tunnel: ${tunnelUrl ? '✓' : '⏳'}, Web: ${webUrl ? '✓' : '⏳'}`);
        }

        // Try to get Metro bundler URL first (port 8081) - this is most reliable
        if (!tunnelUrl) {
          try {
            const metroPreview = await sandbox.getPreviewLink(8081);
            
            if (metroPreview.url) {
              // Metro is ready! Now read logs ONCE to get the exp:// tunnel URL
              const logResult = await sandbox.process.executeCommand(
                "cat expo-server.log",
                projectDir
              );

              const logs = logResult.result || "";
              const expMatch = logs.match(/exp:\/\/[^\s\n\)]+/);
              if (expMatch) {
                tunnelUrl = expMatch[0];
                console.log(`✓ Found tunnel URL: ${tunnelUrl}`);
              }
            }
          } catch (e) {
            // Metro not ready yet, continue waiting
          }
        }

        // Try to get web server URL (port 19006)
        if (!webUrl) {
          try {
            const webPreview = await sandbox.getPreviewLink(19006);
            
            if (webPreview.url) {
              webUrl = webPreview.url;
              console.log(`✓ Web server detected on port 19006`);
            }
          } catch (e) {
            // Web server not ready yet, continue waiting
          }
        }

        // If we have tunnel, we can proceed
        if (tunnelUrl && attempts > 20) {
          if (!webUrl) {
            webUrl = "pending";
          }
          break;
        }
      }

      // Finalize URLs (we already got web URL in the loop above)
      let finalWebUrl = webUrl;
      
      // If webUrl is "pending", get the actual URL
      if (webUrl === "pending") {
        try {
          const webPreview = await sandbox.getPreviewLink(19006);
          if (webPreview.url) {
            finalWebUrl = webPreview.url;
          }
        } catch (e) {
          // Try Metro as fallback
          try {
            const metroPreview = await sandbox.getPreviewLink(8081);
            if (metroPreview.url) {
              finalWebUrl = metroPreview.url;
            }
          } catch (e2) {
            // No web URL available
          }
        }
      }

      if (!tunnelUrl) {
        console.log("\n⚠️  Could not get tunnel URL. Showing logs:");
        const fullLogs = await sandbox.process.executeCommand(
          "cat expo-server.log",
          projectDir
        );
        console.log(fullLogs.result);
      } else {
        console.log("\n✨ Expo URLs ready!");
        console.log(`Mobile (Expo Go): ${tunnelUrl}`);
        console.log(`Web Preview: ${finalWebUrl || 'N/A'}`);
        console.log(`__EXPO_URL__ ${tunnelUrl}`);
        console.log(`__WEB_PREVIEW_URL__ ${finalWebUrl}`);
      }
    } else if (hasNextJS.result?.trim() === "yes") {
      console.log("\n9. Installing project dependencies...");
      const npmInstall = await sandbox.process.executeCommand(
        "npm install",
        projectDir,
        undefined,
        300000 // 5 minute timeout
      );

      if (npmInstall.exitCode !== 0) {
        console.log("Warning: npm install had issues:", npmInstall.result);
      } else {
        console.log("✓ Dependencies installed");
      }

      // Step 10: Start dev server in background
      console.log("\n10. Starting development server in background...");

      // Start the server in background using nohup
      await sandbox.process.executeCommand(
        `nohup npm run dev > dev-server.log 2>&1 &`,
        projectDir,
        { PORT: "3000" }
      );

      console.log("✓ Server started in background");

      // Wait a bit for server to initialize
      console.log("Waiting for server to start...");
      await new Promise((resolve) => setTimeout(resolve, 8000));

      // Check if server is running
      const checkServer = await sandbox.process.executeCommand(
        "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000 || echo 'failed'",
        projectDir
      );

      if (checkServer.result?.trim() === '200') {
        console.log("✓ Server is running!");
      } else {
        console.log("⚠️  Server might still be starting...");
        console.log("You can check logs with: cat dev-server.log");
      }
    } else if (hasStaticHTML.result?.trim() === "yes") {
      console.log("\n9. Detected static HTML file...");
      console.log("Starting simple HTTP server...");

      // Start a simple Python HTTP server for static files
      await sandbox.process.executeCommand(
        `nohup python3 -m http.server 3000 > http-server.log 2>&1 &`,
        projectDir
      );

      console.log("✓ HTTP server started in background");

      // Wait a bit for server to initialize
      console.log("Waiting for server to start...");
      await new Promise((resolve) => setTimeout(resolve, 3000));

      // Check if server is running
      const checkServer = await sandbox.process.executeCommand(
        "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000 || echo 'failed'",
        projectDir
      );

      if (checkServer.result?.trim() === '200') {
        console.log("✓ Server is running!");
      } else {
        console.log("⚠️  Server might still be starting...");
      }
    }

    // Step 11: Get preview URL
    console.log("\n11. Getting preview URL...");

    let preview = { url: "", token: "" };
    const previewPort = hasExpo.result?.trim() === "yes" ? 8081 : 3000;
    preview = await sandbox.getPreviewLink(previewPort);

    console.log(`\n✨ SUCCESS! ${hasExpo.result?.trim() === "yes" ? "Mobile app" : "Website"} generated!`);
    console.log("\n📊 SUMMARY:");
    console.log("===========");
    console.log(`Sandbox ID: ${sandboxId}`);
    console.log(`Project Directory: ${projectDir}`);

    if (hasExpo.result?.trim() === "yes") {
      console.log(`App Type: React Native / Expo`);
      console.log(`Access Method: Scan QR code with Expo Go app`);
    } else {
      console.log(`Preview URL: ${preview.url}`);
      if (preview.token) {
        console.log(`Access Token: ${preview.token}`);
      }
      console.log(`\n🌐 VIEW YOUR WEBSITE:`);
      console.log(preview.url);
    }

    // Step 12: Save generated files locally
    console.log("\n📥 Downloading generated files to local project...");

    const localOutputDir = path.join(__dirname, "../generated-apps", sandboxId);

    try {
      fs.mkdirSync(localOutputDir, { recursive: true });

      // Get list of generated files (exclude node_modules)
      const findResult = await sandbox.process.executeCommand(
        `find ${projectDir} -type f \\( -name "*.tsx" -o -name "*.ts" -o -name "*.json" -o -name "*.js" \\) ! -path "*/node_modules/*" ! -path "*/@anthropic-ai/*" ! -name "expo-server.log"`,
        projectDir
      );

      const files = findResult.result?.split("\n").filter((f) => f.trim()) || [];
      console.log(`Found ${files.length} files to download`);

      let downloadedCount = 0;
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
          downloadedCount++;
          if (downloadedCount <= 10) {
            console.log(`  ✓ ${relativePath}`);
          }
        }
      }

      if (downloadedCount > 10) {
        console.log(`  ... and ${downloadedCount - 10} more files`);
      }

      console.log(`\n✓ Downloaded ${downloadedCount} files to: ${path.resolve(localOutputDir)}`);
    } catch (error) {
      console.error("⚠️  Failed to download files locally:", error);
      console.log("Files remain in sandbox, you can export them later");
    }

    console.log("\n💡 TIPS:");
    console.log("- The sandbox will stay active for debugging");
    console.log(`- Local files: ${path.resolve(localOutputDir)}`);
    console.log("- Server logs: SSH in and run 'cat website-project/dev-server.log'");
    console.log(
      `- To get preview URL again: npx tsx scripts/get-preview-url.ts ${sandboxId}`
    );
    console.log(
      `- To reuse this sandbox: npx tsx scripts/generate-in-daytona.ts ${sandboxId}`
    );
    console.log(`- To remove: npx tsx scripts/remove-sandbox.ts ${sandboxId}`);

    return {
      success: true,
      sandboxId: sandboxId,
      projectDir: projectDir,
      localPath: localOutputDir,
      previewUrl: hasExpo.result?.trim() === "yes" ? "" : preview.url,
    };
  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);

    if (sandbox) {
      console.log(`\nSandbox ID: ${sandboxId}`);
      console.log("The sandbox is still running for debugging.");

      // Try to get debug info
      try {
        const debugInfo = await sandbox.process.executeCommand(
          "pwd && echo '---' && ls -la && echo '---' && test -f generate.js && cat generate.js | head -20 || echo 'No script'",
          `${await sandbox.getUserRootDir()}/website-project`
        );
        console.log("\nDebug info:");
        console.log(debugInfo.result);
      } catch (e) {
        // Ignore
      }
    }

    throw error;
  }
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  let sandboxId: string | undefined;
  let prompt: string | undefined;

  // Parse arguments
  if (args.length > 0) {
    // Check if first arg is a sandbox ID (UUID format)
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(args[0])) {
      sandboxId = args[0];
      prompt = args.slice(1).join(" ");
    } else {
      prompt = args.join(" ");
    }
  }

  if (!prompt) {
    prompt =
      "Create a modern blog website with markdown support and a dark theme. Include a home page, blog listing page, and individual blog post pages.";
  }

  console.log("📝 Configuration:");
  console.log(
    `- Sandbox: ${sandboxId ? `Using existing ${sandboxId}` : "Creating new"}`
  );
  console.log(`- Prompt: ${prompt}`);
  console.log();

  try {
    await generateWebsiteInDaytona(sandboxId, prompt);
  } catch (error) {
    console.error("Failed to generate website:", error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n\n👋 Exiting... The sandbox will continue running.");
  process.exit(0);
});

main();
