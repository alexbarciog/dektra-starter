import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

dotenv.config({ path: path.join(__dirname, "../.env") });

/**
 * SIMPLEST APPROACH:
 * 1. Generate code with Claude
 * 2. Save to generated-apps/
 * 3. Return local path for preview
 * 4. User can copy code to Expo Snack manually or we serve it locally
 */

async function generateLocalPreview(prompt: string) {
  console.log("🚀 Simple Local Generation Starting...\n");

  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Missing ANTHROPIC_API_KEY");
  }

  const timestamp = Date.now();
  const localProjectDir = path.join(__dirname, "../generated-apps", timestamp.toString());

  // STEP 1: Generate with Claude
  console.log("📝 STEP 1: Generating React Native app with Claude...");
  console.log(`Prompt: "${prompt}"\n`);

  fs.mkdirSync(localProjectDir, { recursive: true });

  const claudePrompt = `Create a React Native Expo app for: ${prompt}

REQUIREMENTS:
- Single file App.tsx that exports default function
- Use ONLY these React Native components: View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, SafeAreaView
- Import from 'react-native' only
- TypeScript with proper types
- Use StyleSheet.create() for ALL styling
- Must have: export default function App() { ... }
- Add SafeAreaView as root component
- Use flexbox layout (flex: 1, alignItems, justifyContent)
- Add background color to root View
- Keep it simple, functional, and visually complete
- NO external libraries, NO images, NO icons - only built-in React Native components

IMPORTANT: Output ONLY the App.tsx code, nothing else. No explanations, no markdown code blocks, no backticks.`;

  const appTsxCode = await generateWithClaudeAPI(claudePrompt);

  // STEP 2: Save locally with full project structure
  fs.writeFileSync(path.join(localProjectDir, "App.tsx"), appTsxCode);

  // Create package.json
  const packageJson = {
    name: "generated-app",
    version: "1.0.0",
    main: "node_modules/expo/AppEntry.js",
    scripts: {
      start: "expo start",
      web: "expo start --web"
    },
    dependencies: {
      "expo": "~51.0.0",
      "react": "18.3.1",
      "react-native": "0.76.1",
      "react-dom": "18.3.1",
      "react-native-web": "~0.19.13",
      "expo-status-bar": "~1.12.1"
    }
  };

  fs.writeFileSync(
    path.join(localProjectDir, "package.json"),
    JSON.stringify(packageJson, null, 2)
  );

  // Create app.json with web preview support
  const appJson = {
    expo: {
      name: "Generated App",
      slug: "generated-app",
      version: "1.0.0",
      sdkVersion: "51.0.0",
      platforms: ["ios", "android", "web"],
      web: {
        bundler: "metro",
        output: "static"
      }
    }
  };

  fs.writeFileSync(
    path.join(localProjectDir, "app.json"),
    JSON.stringify(appJson, null, 2)
  );

  // Create instructions file
  const instructions = `# Generated React Native App

## Prompt
${prompt}

## How to run this app:

### Option 1: Expo Snack (Easiest - Instant Preview)
1. Go to https://snack.expo.dev
2. Click "Import" in the top menu
3. Select "Import from file"
4. Upload the App.tsx file from this folder
5. Scan QR code with Expo Go app on your phone

### Option 2: Run Locally
1. Copy this folder somewhere
2. Run: npm install
3. Run: npx expo start
4. Scan QR code with Expo Go app

### Option 3: Copy & Paste
1. Go to https://snack.expo.dev
2. Replace the App.tsx content with the code from this folder
3. Click "Run" and scan QR code

## Files in this folder:
- App.tsx - Your generated app code
- package.json - Dependencies
- app.json - Expo configuration
- README.md - This file
`;

  fs.writeFileSync(path.join(localProjectDir, "README.md"), instructions);

  console.log(`✓ STEP 2: Code saved to: ${localProjectDir}\n`);

  // Show preview of generated code
  console.log("Generated code preview:");
  console.log(appTsxCode.substring(0, 300) + "...\n");

  // STEP 3: Create URLs for display
  const localPath = localProjectDir;
  const snackUrl = "https://snack.expo.dev"; // User will manually import
  const qrCodeUrl = "https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=https://snack.expo.dev";

  console.log("\n✨ SUCCESS!");
  console.log("===========");
  console.log(`Local Path: ${localPath}`);
  console.log(`__LOCAL_PATH__ ${localPath}`);
  console.log(`__SNACK_URL__ ${snackUrl}`);
  console.log(`__QR_CODE_URL__ ${qrCodeUrl}`);
  console.log(`__CODE_LENGTH__ ${appTsxCode.length}`);

  return {
    localPath,
    snackUrl,
    qrCodeUrl,
    codeLength: appTsxCode.length,
    code: appTsxCode
  };
}

async function generateWithClaudeAPI(prompt: string): Promise<string> {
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
    await generateLocalPreview(prompt);
  } catch (error) {
    console.error("\n❌ ERROR:", error);
    process.exit(1);
  }
}

main();
