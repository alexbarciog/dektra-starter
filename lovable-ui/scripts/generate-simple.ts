import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";
import { spawn } from "child_process";

dotenv.config({ path: path.join(__dirname, "../../.env") });

/**
 * SIMPLE FLOW:
 * 1. Claude Code generates app locally
 * 2. Save to generated-apps/
 * 3. Upload to Daytona
 * 4. Start Expo
 * 5. Get URLs
 */

async function generateSimple(prompt: string) {
  console.log("🚀 Simple Generation Flow Starting...\n");

  if (!process.env.DAYTONA_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    throw new Error("Missing API keys");
  }

  const timestamp = Date.now();
  const localProjectDir = path.join(__dirname, "../generated-apps", timestamp.toString());

  // STEP 1: Generate locally with Claude Code
  console.log("📝 STEP 1: Generating app with Claude Code (locally)...");
  console.log(`Prompt: "${prompt}"\n`);

  fs.mkdirSync(localProjectDir, { recursive: true });

  // Initialize basic Expo project structure
  console.log("Creating Expo project structure...");

  const packageJson = {
    name: "expo-app",
    version: "1.0.0",
    main: "node_modules/expo/AppEntry.js",
    scripts: {
      start: "expo start",
      android: "expo start --android",
      ios: "expo start --ios",
      web: "expo start --web"
    },
    dependencies: {
      "expo": "~54.0.0",
      "react": "18.3.1",
      "react-native": "0.78.7",
      "react-dom": "18.3.1",
      "react-native-web": "~0.19.13",
      "expo-status-bar": "~2.1.0"
    },
    devDependencies: {
      "@babel/core": "^7.26.0",
      "@types/react": "~18.3.18",
      "typescript": "^5.3.0"
    }
  };

  const appJson = {
    expo: {
      name: "Generated App",
      slug: "generated-app",
      version: "1.0.0",
      orientation: "portrait",
      userInterfaceStyle: "light",
      platforms: ["ios", "android", "web"],
      sdkVersion: "54.0.0",
      web: {
        bundler: "metro",
        output: "static"
      }
    }
  };

  const tsConfig = {
    extends: "expo/tsconfig.base",
    compilerOptions: {
      strict: true
    }
  };

  const babelConfig = `module.exports = function(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};`;

  const indexJs = `import { registerRootComponent } from 'expo';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
`;

  fs.writeFileSync(path.join(localProjectDir, "package.json"), JSON.stringify(packageJson, null, 2));
  fs.writeFileSync(path.join(localProjectDir, "app.json"), JSON.stringify(appJson, null, 2));
  fs.writeFileSync(path.join(localProjectDir, "tsconfig.json"), JSON.stringify(tsConfig, null, 2));
  fs.writeFileSync(path.join(localProjectDir, "babel.config.js"), babelConfig);
  fs.writeFileSync(path.join(localProjectDir, "index.js"), indexJs);

  console.log("✓ Project structure created");

  // Generate App.tsx with Claude Code
  console.log("\nGenerating App.tsx with Claude Code...");

  const claudePrompt = `Create a React Native Expo MOBILE APP for: ${prompt}

IMPORTANT: This is a MOBILE APP for iOS and Android. It can be previewed on the web using Expo's web preview (React Native for Web), but you should NOT build separate websites or use browser-specific APIs. The app will automatically work on web preview - no additional web-specific code needed.

REQUIREMENTS:
- Single file App.tsx that exports default function
- Use ONLY these React Native components: View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, SafeAreaView
- Import from 'react-native' only: import { View, Text, StyleSheet } from 'react-native';
- TypeScript with proper types
- Use StyleSheet.create() for ALL styling
- Must have a default export: export default function App() { ... }
- Add SafeAreaView as root component
- Use flexbox layout (flex: 1, alignItems, justifyContent)
- Add background color to root View
- Keep it simple, functional, and visually complete
- NO external libraries, NO images, NO icons - only built-in React Native components

EXAMPLE STRUCTURE:
import React from 'react';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';

export default function App() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Your App Here</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
});

IMPORTANT: Output ONLY the App.tsx code, nothing else. No explanations, no markdown code blocks, no backticks.`;

  const appTsxCode = await generateWithClaudeAPI(claudePrompt);

  fs.writeFileSync(path.join(localProjectDir, "App.tsx"), appTsxCode);
  console.log("✓ App.tsx generated and saved");

  // Also save the code to logs for debugging
  console.log("\nGenerated code preview:");
  console.log(appTsxCode.substring(0, 300) + "...");

  // STEP 2: Already saved above to generated-apps/
  console.log(`\n✓ STEP 2: Code saved to: ${localProjectDir}`);

  // STEP 3: Upload to Daytona
  console.log("\n📤 STEP 3: Uploading to Daytona sandbox...");

  const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY });

  const sandbox = await daytona.create({
    public: true,
    image: "node:20",
  });

  const sandboxId = sandbox.id;
  console.log(`✓ Sandbox created: ${sandboxId}`);

  const rootDir = await sandbox.getUserRootDir();
  const remoteProjectDir = "/tmp/expo-app";

  await sandbox.process.executeCommand(`mkdir -p ${remoteProjectDir}`, rootDir);

  // Upload all files
  const files = fs.readdirSync(localProjectDir);
  for (const file of files) {
    const content = fs.readFileSync(path.join(localProjectDir, file), "utf-8");
    await sandbox.process.executeCommand(
      `cat > ${remoteProjectDir}/${file} << 'EOFMARKER'\n${content}\nEOFMARKER`,
      rootDir
    );
    console.log(`  ✓ Uploaded ${file}`);
  }

  console.log("✓ All files uploaded");

  // STEP 4: Start Expo
  console.log("\n🚀 STEP 4: Starting Expo in sandbox...");

  // Install latest Expo CLI globally
  console.log("Installing latest Expo CLI...");
  await sandbox.process.executeCommand(
    "npm install -g expo-cli@latest",
    rootDir,
    {},
    180000
  );
  console.log("✓ Expo CLI installed");

  // Install all dependencies (package.json already has latest versions)
  console.log("Installing dependencies with latest Expo SDK 54...");
  await sandbox.process.executeCommand(
    "npm install",
    remoteProjectDir,
    {},
    300000
  );
  console.log("✓ Dependencies installed (Expo SDK 54)");

  // Check if Expo needs update
  console.log("Checking Expo version...");
  const expoVersionCheck = await sandbox.process.executeCommand(
    "npx expo --version || npm install -g @expo/ngrok@latest",
    remoteProjectDir,
    {},
    60000
  );
  console.log(`✓ Expo check: ${expoVersionCheck.result?.substring(0, 50)}`);

  // Start Expo with web only (tunnel is unreliable, skip it)
  console.log("\nStarting Expo web server...");
  await sandbox.process.executeCommand(
    "nohup npx expo start --web > expo-server.log 2>&1 &",
    remoteProjectDir,
    { CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_NO_DOTENV: "1" }
  );
  console.log("✓ Expo starting...");

  // Wait for Expo to start
  await new Promise(resolve => setTimeout(resolve, 15000));

  // STEP 5: Get web preview URL
  console.log("\n🔗 STEP 5: Getting web preview URL...");

  let webUrl = "";
  let attempts = 0;

  // Try to get web preview URL from Daytona
  while (!webUrl && attempts < 24) {
    attempts++;
    await new Promise(resolve => setTimeout(resolve, 5000));

    try {
      const webPreview = await sandbox.getPreviewLink(19006);
      webUrl = webPreview.url;
      console.log(`✓ Web preview URL: ${webUrl}`);
      break;
    } catch (e) {
      if (attempts % 3 === 0) {
        console.log(`  Waiting for web server... (${attempts * 5}s)`);

        // Check logs for errors
        const logs = await sandbox.process.executeCommand(
          "tail -30 expo-server.log",
          remoteProjectDir
        );

        if (logs.result) {
          // Look for errors or important messages
          const logLines = logs.result.split('\n');
          const errors = logLines.filter(line =>
            line.includes('error') ||
            line.includes('Error') ||
            line.includes('failed') ||
            line.includes('Failed')
          );

          if (errors.length > 0) {
            console.log(`  ⚠️  Errors found: ${errors.join('\n  ')}`);
          } else {
            console.log(`  Recent output: ${logs.result.substring(logs.result.length - 200)}`);
          }
        }
      }
    }
  }

  if (!webUrl) {
    console.log("\n⚠️  Web preview not ready, checking full logs...");
    const fullLogs = await sandbox.process.executeCommand(
      "cat expo-server.log",
      remoteProjectDir
    );
    console.log(`Full logs:\n${fullLogs.result}`);

    // Try to check if the process is even running
    const psCheck = await sandbox.process.executeCommand(
      "ps aux | grep expo || echo 'No expo process found'",
      remoteProjectDir
    );
    console.log(`Process check:\n${psCheck.result}`);

    throw new Error("Failed to get web preview URL after waiting 2 minutes");
  }

  // After getting the URL, check if the app is actually rendering
  console.log("\nVerifying app is rendering...");
  await new Promise(resolve => setTimeout(resolve, 5000));

  const finalLogs = await sandbox.process.executeCommand(
    "tail -50 expo-server.log",
    remoteProjectDir
  );

  if (finalLogs.result?.includes('error') || finalLogs.result?.includes('Error')) {
    console.log("⚠️  Warning: Errors detected in logs:");
    console.log(finalLogs.result);
  }

  console.log("\n✨ SUCCESS!");
  console.log("===========");
  console.log(`Sandbox: ${sandboxId}`);
  console.log(`Local: ${localProjectDir}`);
  console.log(`Remote: ${remoteProjectDir}`);
  console.log(`__WEB_PREVIEW_URL__ ${webUrl}`);

  return { sandboxId, localProjectDir, expoUrl: "", webUrl };
}

async function generateWithClaudeAPI(prompt: string): Promise<string> {
  // Use Anthropic API directly for simple generation
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Claude API error: ${JSON.stringify(data)}`);
  }

  let code = data.content[0].text;

  // Clean up if Claude wrapped it in markdown
  code = code.replace(/```typescript\n?/g, "").replace(/```tsx\n?/g, "").replace(/```\n?/g, "");

  return code.trim();
}

// CLI
async function main() {
  const prompt = process.argv.slice(2).join(" ") || "Create a hello world app";

  try {
    await generateSimple(prompt);
  } catch (error) {
    console.error("\n❌ ERROR:", error);
    process.exit(1);
  }
}

main();
