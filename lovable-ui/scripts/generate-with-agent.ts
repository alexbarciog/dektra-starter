import { Daytona } from "@daytonaio/sdk";
import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

// Types for tool results
type ToolResult = {
  type: "tool_result";
  tool_use_id: string;
  content: string;
};

type Message = {
  role: "user" | "assistant";
  content: string | Array<any>;
};

async function generateWithAgent(sandboxIdArg?: string, prompt?: string) {
  console.log("🤖 Starting AI agent-driven generation in Daytona...\n");

  if (!process.env.DAYTONA_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    console.error("ERROR: DAYTONA_API_KEY and ANTHROPIC_API_KEY must be set");
    process.exit(1);
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  const anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  let sandbox: any;
  let sandboxId = sandboxIdArg;

  try {
    // Step 1: Create or get sandbox
    if (sandboxId) {
      console.log(`1. Using existing sandbox: ${sandboxId}`);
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

    const rootDir = await sandbox.getUserRootDir();
    console.log(`✓ Working directory: ${rootDir}`);

    // Step 2: Setup project directory
    console.log("\n2. Setting up project directory...");
    const projectDir = `/tmp/expo-app`;
    await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);
    console.log(`✓ Created project directory: ${projectDir}`);

    // Define tools for Claude to interact with Daytona
    const tools: Anthropic.Tool[] = [
      {
        name: "execute_command",
        description:
          "Execute a shell command in the Daytona sandbox. Use this to run any command like npm install, expo start, etc. Returns the command output.",
        input_schema: {
          type: "object",
          properties: {
            command: {
              type: "string",
              description: "The shell command to execute",
            },
            workdir: {
              type: "string",
              description: "Working directory (defaults to project directory)",
            },
          },
          required: ["command"],
        },
      },
      {
        name: "write_file",
        description:
          "Write content to a file in the sandbox. Use this to create source code files, config files, etc.",
        input_schema: {
          type: "object",
          properties: {
            filepath: {
              type: "string",
              description: "Path to the file (relative to project directory)",
            },
            content: {
              type: "string",
              description: "Content to write to the file",
            },
          },
          required: ["filepath", "content"],
        },
      },
      {
        name: "read_file",
        description:
          "Read the contents of a file in the sandbox. Use this to check what's in config files, logs, etc.",
        input_schema: {
          type: "object",
          properties: {
            filepath: {
              type: "string",
              description: "Path to the file (relative to project directory)",
            },
          },
          required: ["filepath"],
        },
      },
    ];

    // Initial system prompt for Claude
    const systemPrompt = `You are an expert React Native/Expo mobile app developer working in a Daytona cloud sandbox.

Your task is to create a fully functional React Native mobile app using Expo based on the user's requirements.

STEP-BY-STEP PROCESS:
1. Initialize Expo: npx create-expo-app@latest . --template blank-typescript
2. Edit App.tsx to match user's request (keep it simple, single file)
3. Install dependencies if needed: npm install
4. Install web support: npx expo install react-dom react-native-web
5. Install ngrok: npm install -g @expo/ngrok
6. Start Expo: nohup npx expo start --tunnel --web > expo-server.log 2>&1 &
7. Wait 30 seconds, then check logs: cat expo-server.log
8. Verify you see "exp://" URL in logs - if not, wait another 30 seconds and check again
9. Once you see the tunnel URL, say "App is ready and Expo tunnel is running"

IMPORTANT RULES:
- Use ONLY React Native components (View, Text, TouchableOpacity, StyleSheet) - NO HTML
- Style with StyleSheet.create() from 'react-native'
- Handle errors: if npm install fails, try again or install packages individually
- NEVER use 'tail -f' - use 'cat' or 'tail -20' to read logs
- The tunnel takes 1-2 minutes to establish - keep checking logs until you see exp://

Project directory: ${projectDir}

Be patient with the tunnel - it WILL appear in expo-server.log after 1-2 minutes.`;

    const userPrompt =
      prompt || "Create a simple React Native todo list mobile app";

    console.log(`\n3. Starting AI agent with prompt: "${userPrompt}"\n`);

    const messages: Message[] = [
      {
        role: "user",
        content: userPrompt,
      },
    ];

    let continueLoop = true;
    let iterationCount = 0;
    const maxIterations = 30; // Prevent infinite loops

    while (continueLoop && iterationCount < maxIterations) {
      iterationCount++;
      console.log(`\n--- Iteration ${iterationCount} ---`);

      // Call Claude with current conversation
      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4096,
        system: systemPrompt,
        messages: messages,
        tools: tools,
      });

      console.log(`\nClaude's response (stop reason: ${response.stop_reason})`);

      // Process response content
      const toolResults: ToolResult[] = [];
      let hasToolUse = false;

      for (const block of response.content) {
        if (block.type === "text") {
          console.log(`\n[Claude]: ${block.text}`);
        } else if (block.type === "tool_use") {
          hasToolUse = true;
          console.log(`\n[Tool Use]: ${block.name}`);
          console.log(`Input:`, JSON.stringify(block.input, null, 2));

          let result = "";

          try {
            // Execute the requested tool
            if (block.name === "execute_command") {
              const workdir = block.input.workdir || projectDir;
              const command = block.input.command;
              console.log(`Executing: ${command} (in ${workdir})`);

              // Check if this is a long-running server command that should run in background
              const isServerCommand = command.includes("expo start") || command.includes("npm run dev") || command.includes("npm start");

              if (isServerCommand) {
                // Run in background with nohup and redirect output to log file
                const bgCommand = `nohup ${command} > expo-server.log 2>&1 &`;
                console.log(`Running in background: ${bgCommand}`);
                await sandbox.process.executeCommand(bgCommand, workdir, {}, 5000);

                // Wait a bit for server to start
                await new Promise(resolve => setTimeout(resolve, 5000));

                // Check if server started by reading log
                const logCheck = await sandbox.process.executeCommand(
                  "tail -20 expo-server.log",
                  workdir,
                  {},
                  5000
                );

                result = `Server started in background. Recent logs:\n${logCheck.result}`;
                console.log(`Result: ${result}`);
              } else {
                // Regular command with timeout
                // Check if command contains problematic patterns
                if (command.includes("tail -f") || command.includes("watch ")) {
                  result = `Error: Command '${command}' would run forever. Use 'tail -20' or 'cat' instead of 'tail -f'`;
                  console.log(result);
                } else {
                  const cmdResult = await sandbox.process.executeCommand(
                    command,
                    workdir,
                    {},
                    120000 // 2 min timeout
                  );
                  result = `Exit code: ${cmdResult.exitCode}\nOutput:\n${cmdResult.result}`;
                  console.log(`Result: ${result}`);
                }
              }
            } else if (block.name === "write_file") {
              const fullPath = `${projectDir}/${block.input.filepath}`;
              console.log(`Writing file: ${fullPath}`);
              // Create directory if needed
              const dir = path.dirname(block.input.filepath);
              if (dir !== ".") {
                await sandbox.process.executeCommand(
                  `mkdir -p ${projectDir}/${dir}`,
                  rootDir
                );
              }
              // Write file using echo (escape special chars)
              const content = block.input.content
                .replace(/\\/g, "\\\\")
                .replace(/"/g, '\\"')
                .replace(/`/g, "\\`")
                .replace(/\$/g, "\\$");
              await sandbox.process.executeCommand(
                `cat > ${fullPath} << 'EOFMARKER'\n${block.input.content}\nEOFMARKER`,
                rootDir
              );
              result = `File written successfully: ${fullPath}`;
              console.log(result);
            } else if (block.name === "read_file") {
              const fullPath = `${projectDir}/${block.input.filepath}`;
              console.log(`Reading file: ${fullPath}`);
              const readResult = await sandbox.process.executeCommand(
                `cat ${fullPath}`,
                rootDir
              );
              result = readResult.result || "File is empty or not found";
              console.log(`Read ${result.length} characters`);
            }
          } catch (error: any) {
            result = `Error: ${error.message}`;
            console.error(result);
          }

          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: result,
          });
        }
      }

      // Add assistant's response to conversation
      messages.push({
        role: "assistant",
        content: response.content,
      });

      // If there were tool uses, send results back to Claude
      if (hasToolUse && toolResults.length > 0) {
        messages.push({
          role: "user",
          content: toolResults,
        });
      }

      // Check if we should continue
      if (response.stop_reason === "end_turn") {
        console.log("\n✓ Agent completed the task!");
        continueLoop = false;
      } else if (response.stop_reason === "max_tokens") {
        console.log("\n⚠️  Response truncated due to max tokens");
      }
    }

    if (iterationCount >= maxIterations) {
      console.log(
        "\n⚠️  Reached maximum iterations. App may not be complete."
      );
    }

    // Step 4: Get preview URL
    console.log("\n4. Getting preview URL...");

    // Wait for Expo tunnel to establish using port checks
    console.log("\n4. Waiting for Expo tunnel URL (this takes 1-2 minutes)...");

    let expoUrl = "";
    let webUrl = "";
    let attempts = 0;
    const maxAttempts = 60; // 60 * 3 seconds = ~3 minutes

    while (!expoUrl && attempts < maxAttempts) {
      attempts++;
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Show progress every 10 seconds
      if (attempts % 4 === 0) {
        console.log(`  Still waiting for tunnel... (${attempts * 3}s elapsed)`);
      }

      // Try to get Metro bundler URL (port 8081) - this is most reliable
      try {
        const metroPreview = await sandbox.getPreviewLink(8081);
        
        if (metroPreview.url) {
          // Metro is ready! Now read logs ONCE to get the exp:// tunnel URL
          const logsCheck = await sandbox.process.executeCommand(
            "cat expo-server.log 2>/dev/null || echo 'no logs'",
            projectDir
          );

          if (logsCheck.result) {
            const expMatch = logsCheck.result.match(/exp:\/\/[^\s\n\)]+/);
            if (expMatch) {
              expoUrl = expMatch[0];
              console.log(`✓ Found Expo tunnel URL: ${expoUrl}`);
              break;
            }
          }
        }
      } catch (e) {
        // Metro not ready yet, continue waiting
      }
    }

    if (!expoUrl) {
      console.log("\n⚠️  Tunnel URL not found after waiting. Checking full logs:");
      const fullLogs = await sandbox.process.executeCommand(
        "cat expo-server.log",
        projectDir
      );
      console.log(fullLogs.result?.substring(fullLogs.result.length - 500)); // Last 500 chars
    }

    // Get web preview URL
    console.log("\n5. Getting web preview URL...");
    try {
      const webPreview = await sandbox.getPreviewLink(19006);
      webUrl = webPreview.url;
      console.log(`✓ Web preview: ${webUrl}`);
    } catch (e) {
      // Try port 8081 as fallback
      try {
        const metroPreview = await sandbox.getPreviewLink(8081);
        webUrl = metroPreview.url;
        console.log(`✓ Metro preview (fallback): ${webUrl}`);
      } catch (e2) {
        console.log("⚠️  Web preview not ready yet");
      }
    }

    // Step 6: Save generated files locally
    console.log("\n6. Downloading generated files to local project...");

    const localOutputDir = path.join(__dirname, "../generated-apps", sandboxId);

    try {
      fs.mkdirSync(localOutputDir, { recursive: true });

      // Get list of generated files (exclude node_modules)
      const findResult = await sandbox.process.executeCommand(
        `find ${projectDir} -type f \\( -name "*.tsx" -o -name "*.ts" -o -name "*.json" -o -name "*.js" \\) ! -path "*/node_modules/*" ! -name "expo-server.log" | head -20`,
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
          if (downloadedCount <= 5) {
            console.log(`  ✓ ${relativePath}`);
          }
        }
      }

      if (downloadedCount > 5) {
        console.log(`  ... and ${downloadedCount - 5} more files`);
      }

      console.log(`\n✓ Downloaded ${downloadedCount} files to: ${path.resolve(localOutputDir)}`);
    } catch (error) {
      console.error("⚠️  Failed to download files locally:", error);
      console.log("Files remain in sandbox at:", projectDir);
    }

    console.log(`\n✨ SUCCESS! Mobile app generated!`);
    console.log("\n📊 SUMMARY:");
    console.log("===========");
    console.log(`Sandbox ID: ${sandboxId}`);
    console.log(`Remote Directory: ${projectDir}`);
    console.log(`Local Directory: ${path.resolve(localOutputDir)}`);
    if (expoUrl) console.log(`__EXPO_URL__ ${expoUrl}`);
    if (webUrl) console.log(`__WEB_PREVIEW_URL__ ${webUrl}`);

    return {
      success: true,
      sandboxId: sandboxId,
      projectDir: projectDir,
      localPath: localOutputDir,
      expoUrl: expoUrl,
      webUrl: webUrl,
    };
  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    if (sandbox) {
      console.log(`\nSandbox ID: ${sandboxId}`);
      console.log("The sandbox is still running for debugging.");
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
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(args[0])) {
      sandboxId = args[0];
      prompt = args.slice(1).join(" ");
    } else {
      prompt = args.join(" ");
    }
  }

  console.log("📝 Configuration:");
  console.log(
    `- Sandbox: ${sandboxId ? `Using existing ${sandboxId}` : "Creating new"}`
  );
  console.log(`- Prompt: ${prompt || "Default todo list app"}`);
  console.log();

  try {
    await generateWithAgent(sandboxId, prompt);
  } catch (error) {
    console.error("Failed to generate app:", error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n\n👋 Exiting... The sandbox will continue running.");
  process.exit(0);
});

main();
