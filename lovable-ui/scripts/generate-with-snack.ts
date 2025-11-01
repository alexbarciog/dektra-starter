import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";
import { execSync } from "child_process";
import { Daytona } from "@daytonaio/sdk";

// Load environment from repo root then local app .env (local overrides root)
dotenv.config({ path: path.join(__dirname, "../../.env") });
dotenv.config({ path: path.join(__dirname, "../.env") });

/**
 * ULTRA SIMPLE FLOW WITH EXPO SNACK:
 * 1. Generate code with Claude
 * 2. Save to generated-apps/
 * 3. Upload to Snack.expo.dev
 * 4. Get QR code + web preview instantly!
 */

async function generateWithSnack(prompt: string) {
  console.log("🚀 Simple Snack Generation Flow Starting...\n");

  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Missing ANTHROPIC_API_KEY");
  }

  const timestamp = Date.now();
  const localProjectDir = path.join(__dirname, "../generated-apps", timestamp.toString());

  // STEP 1: Generate with Claude
  console.log("📝 STEP 1: Generating React Native app with Claude...");
  console.log(`Prompt: "${prompt}"\n`);

  fs.mkdirSync(localProjectDir, { recursive: true });

  // First, get Claude's analysis
  console.log("🤔 Analyzing request with Claude Code SDK...");
  const analysisPrompt = `You are Claude Code SDK, an expert React Native developer AI assistant.

USER REQUEST: ${prompt}

TASK: Analyze what the user wants and create a plan.

1. UNDERSTAND: What is the main purpose of this app?
2. PLAN: What key features and components are needed?
3. EXPLAIN: Describe your approach conversationally

Keep it brief (2-3 sentences).`;

  const analysisResponse = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 512,
      messages: [{ role: "user", content: analysisPrompt }],
    }),
  });

  const analysisData = await analysisResponse.json();
  const extractText = (data: any): string => {
    try {
      if (typeof data?.content === "string") return data.content as string;
      if (Array.isArray(data?.content)) {
        const combined = data.content
          .map((c: any) => (typeof c?.text === "string" ? c.text : ""))
          .join("");
        if (combined.trim()) return combined;
      }
    } catch {}
    return "Build a minimal viable app with a home screen and basic structure.";
  };
  const analysis = extractText(analysisData);

  console.log(`\n💡 Claude's Plan: ${analysis}\n`);

  const claudePrompt = `You are Claude Code SDK. Plan: ${analysis}

Now create a complete React Native Expo app for: ${prompt}

OUTPUT FORMAT (STRICT): Return ONLY a minified JSON object with this exact top-level shape, no markdown, no commentary:
{
  "files": {
    "App.js": "<file contents>",
    "components/Button.js": "<file contents>",
    "screens/HomeScreen.js": "<file contents>",
    "assets/README.txt": "<optional content>"
  },
  "dependencies": {
    "expo": "~54.0.0",
    "react": "18.3.1",
    "react-native": "0.78.7",
    "expo-status-bar": "~2.1.0"
  },
  "summary": "One-sentence summary of what was built"
}

REQUIREMENTS:
- Must include an entry file "App.js" with a default export React component.
- Use StyleSheet.create for styling.
- Keep dependencies minimal (prefer built-ins).
- If you add extra files, put them under sensible paths (e.g., components/, screens/).
- Do NOT include package.json or app.json in files (Snack manages these via manifest/dependencies fields).
- IMPORTANT: This is a MOBILE APP (iOS/Android). It can be previewed on web via Expo web preview, but do NOT build separate websites or use browser-specific APIs.
- Do NOT include markdown code fences or explanations. Return ONLY valid JSON.
`;

  const raw = await generateWithClaudeAPI(claudePrompt);

  // Attempt to parse JSON with robust sanitization and balanced-brace extraction.
  function sanitizeAndParseJson(input: string): any {
    if (!input) throw new Error("Empty response from Claude.");
    let s = String(input);
    s = s.replace(/\r/g, "");
    // Strip code fences
    s = s
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "");
    // Normalize smart quotes
    s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    // Prefer starting at {"files"
    let startIdx = s.indexOf('{"files"');
    if (startIdx === -1) startIdx = s.indexOf('{');
    if (startIdx === -1) throw new Error("No JSON object found in Claude response.");
    let depth = 0;
    let endIdx = -1;
    let inString = false;
    let escape = false;
    for (let i = startIdx; i < s.length; i++) {
      const ch = s[i];
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) { endIdx = i; break; }
      }
    }
    if (endIdx === -1) throw new Error("Unbalanced JSON braces in Claude response.");
    let candidate = s.slice(startIdx, endIdx + 1);
    // Remove trailing commas
    candidate = candidate.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(candidate);
  }

  const parsed = sanitizeAndParseJson(raw);
  const files: Record<string, string> = parsed.files || {};
  const summary: string = parsed.summary || "";
  const deps: Record<string, string> = parsed.dependencies || {};

  if (!files["App.js"]) {
    throw new Error("Missing required entry file App.js in returned files.");
  }

  // STEP 2: Save locally all files
  for (const [relPath, contents] of Object.entries(files)) {
    const outPath = path.join(localProjectDir, relPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, contents);
  }
  console.log(`✓ STEP 2: Saved ${Object.keys(files).length} file(s) to: ${localProjectDir}\n`);

  // STEP 2.5: Push to GitHub (optional, via env)
  let gitRepoUrl = "";
  try {
    if (process.env.GITHUB_TOKEN && (process.env.GITHUB_OWNER || process.env.GITHUB_ORG)) {
      console.log("🔗 STEP 2.5: Pushing project to GitHub...");
      const repoResult = await pushToGitHub({
        localDir: localProjectDir,
        suggestedName: `ai-app-${timestamp}`,
        description: summary || `Generated via prompt: ${prompt}`,
        visibility: (process.env.GITHUB_VISIBILITY as "public" | "private") || "private",
        owner: process.env.GITHUB_OWNER,
        org: process.env.GITHUB_ORG,
        token: process.env.GITHUB_TOKEN!,
      });
      gitRepoUrl = repoResult.htmlUrl;
      console.log(`✓ GitHub repo: ${gitRepoUrl}`);
    } else {
      console.log("(Skipping GitHub push: set GITHUB_TOKEN and GITHUB_OWNER or GITHUB_ORG to enable)");
    }
  } catch (e: any) {
    console.warn("⚠️  GitHub push skipped due to error:", e.message);
  }

  // STEP 3: Upload to Expo Snack with multiple files support
  console.log("📤 STEP 3: Uploading to Expo Snack...");

  const codeMap: Record<string, { type: string; contents: string }> = {};
  for (const [relPath, contents] of Object.entries(files)) {
    // Snack prefers JS; keep .js as-is. If someone returned .tsx, rename key to .js.
    const snackKey = relPath.endsWith('.tsx') ? relPath.replace(/\.tsx$/i, '.js') : relPath;
    const fixed = relPath.endsWith('.tsx') ? contents.replace(/\.tsx/g, '.js') : contents;
    codeMap[snackKey] = { type: "CODE", contents: fixed };
  }

  // Ensure App.js exists after possible renames
  if (!codeMap["App.js"]) {
    // If an alternative entry like App.tsx existed, it was renamed to App.js above
    if (codeMap["App.js"]) {
      // already handled
    } else {
      throw new Error("Snack payload missing App.js after processing.");
    }
  }

  const snackPayload = {
    manifest: {
      name: `AI Generated App - ${prompt.substring(0, 50)}`,
      description: summary || `Generated with Claude: ${prompt}`,
      sdkVersion: "54.0.0"
    },
    code: codeMap,
    dependencies: {
      // Let Snack resolve core RN/React; provide Expo and status bar explicitly
      "expo": deps["expo"] || "~54.0.0",
      "expo-status-bar": deps["expo-status-bar"] || "~2.1.0",
      ...Object.fromEntries(
        Object.entries(deps).filter(([k]) => !["react","react-native"].includes(k))
      )
    }
  } as any;

  let snackUrl = "";
  let snackId = "";
  let qrCodeUrl = "";

  try {
    console.log("Calling Snack API...");

    const snackResponse = await fetch("https://exp.host/--/api/v2/snack/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(snackPayload)
    });

    console.log(`Snack API Response Status: ${snackResponse.status}`);

    if (!snackResponse.ok) {
      const errorText = await snackResponse.text();
      console.error("Snack API Error:", errorText.substring(0, 500));
      throw new Error(`Snack API failed: ${snackResponse.status}`);
    }

    const snackResult = await snackResponse.json();
    console.log("Snack API Result:", JSON.stringify(snackResult).substring(0, 200));

    // Extract Snack ID - try multiple possible field names
    snackId = snackResult.id || snackResult.hash_id || snackResult.hashId || snackResult.slug;

    if (!snackId) {
      console.error("Full Snack Response:", JSON.stringify(snackResult));
      throw new Error("No Snack ID found in response");
    }

    snackUrl = `https://snack.expo.dev/${snackId}`;
    qrCodeUrl = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrl)}&size=400`;

    console.log(`✓ Snack created: ${snackUrl}`);
    console.log(`✓ QR Code: ${qrCodeUrl}`);
  } catch (error: any) {
    console.error("Failed to create Snack:", error.message);
    throw new Error(`Snack creation failed: ${error.message}`);
  }

  console.log("\n✨ SUCCESS!");
  console.log("===========");
  console.log(`Local: ${localProjectDir}`);
  console.log(`__SNACK_URL__ ${snackUrl}`);
  console.log(`__QR_CODE_URL__ ${qrCodeUrl}`);
  if (gitRepoUrl) console.log(`__GITHUB_REPO__ ${gitRepoUrl}`);

  // STEP 4: Daytona run (optional)
  try {
    if (process.env.DAYTONA_API_KEY && gitRepoUrl) {
      console.log("🏁 STEP 4: Creating Daytona sandbox and cloning repo...");
      const { sandboxId, projectDir } = await runInDaytona({
        repoUrl: gitRepoUrl,
      });
      console.log(`✓ Daytona sandbox: ${sandboxId}`);
      console.log(`__DAYTONA_SANDBOX__ ${sandboxId}`);
      console.log(`__DAYTONA_PROJECT_DIR__ ${projectDir}`);
    } else {
      console.log("(Skipping Daytona run: requires DAYTONA_API_KEY and a GitHub repo URL)");
    }
  } catch (e: any) {
    console.warn("⚠️  Daytona step skipped due to error:", e.message);
  }

  return {
    snackUrl,
    qrCodeUrl,
    localProjectDir,
    gitRepoUrl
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

  let code: string = (() => {
    if (typeof data?.content === "string") return data.content as string;
    if (Array.isArray(data?.content)) {
      const combined = data.content
        .map((c: any) => (typeof c?.text === "string" ? c.text : ""))
        .join("");
      if (combined.trim()) return combined;
    }
    throw new Error("Claude response missing text content.");
  })();

  // Clean up if Claude wrapped it in markdown
  code = code
    .replace(/\r/g, "")
    .replace(/```typescript\n?/gi, "")
    .replace(/```tsx\n?/gi, "")
    .replace(/```json\n?/gi, "")
    .replace(/```\n?/g, "");

  return code.trim();
}

type PushToGitHubArgs = {
  localDir: string;
  suggestedName: string;
  description: string;
  visibility: "public" | "private";
  owner?: string; // user-owned repo
  org?: string;   // org-owned repo
  token: string;
};

async function pushToGitHub(args: PushToGitHubArgs): Promise<{ htmlUrl: string; sshUrl: string; name: string; fullName: string; }>{
  const { localDir, suggestedName, description, visibility, owner, org, token } = args;
  const repoName = suggestedName.toLowerCase().replace(/[^a-z0-9-_]/g, "-").slice(0, 100) || `ai-app-${Date.now()}`;
  const apiUrl = org
    ? `https://api.github.com/orgs/${org}/repos`
    : `https://api.github.com/user/repos`;

  const createRes = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      "Accept": "application/vnd.github+json",
    },
    body: JSON.stringify({
      name: repoName,
      description,
      private: visibility !== "public",
      has_issues: true,
      has_projects: false,
      has_wiki: false,
      auto_init: false,
    }),
  });
  if (!createRes.ok) {
    const text = await createRes.text();
    throw new Error(`Failed to create GitHub repo: ${createRes.status} ${text}`);
  }
  const repo = await createRes.json();
  const fullName: string = repo.full_name; // owner/name
  const htmlUrl: string = repo.html_url;

  // Initialize git locally and push
  const remoteHttps = `https://x-access-token:${token}@github.com/${fullName}.git`;
  const run = (cmd: string) => execSync(cmd, { cwd: localDir, stdio: "ignore" });
  run("git init");
  run("git config user.email \"bot@local\"");
  run("git config user.name \"AI Generator\"");
  run("git add .");
  run("git commit -m \"Initial commit (auto-generated)\"");
  run("git branch -M main");
  run(`git remote add origin ${remoteHttps}`);
  run("git push -u origin main");

  return { htmlUrl, sshUrl: repo.ssh_url, name: repo.name, fullName };
}

async function runInDaytona(args: { repoUrl: string }): Promise<{ sandboxId: string; projectDir: string }>{
  const { repoUrl } = args;
  const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY! });
  
  // Build environment variables with GitHub credentials for private repo cloning
  const envVars: Record<string, string> = {};
  if (process.env.GITHUB_TOKEN) {
    envVars.GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  }
  if (process.env.GITHUB_OWNER) {
    envVars.GITHUB_OWNER = process.env.GITHUB_OWNER;
  }
  
  const sandbox = await daytona.create({ 
    public: true, 
    image: "node:20",
    env: envVars 
  });
  const sandboxId = sandbox.id;
  const rootDir = await sandbox.getUserRootDir();
  const projectDir = `/tmp/generated-${Date.now()}`;
  
  await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);
  
  // Use authenticated git clone URL if GITHUB_TOKEN is available
  let cloneUrl = repoUrl;
  if (process.env.GITHUB_TOKEN && repoUrl.includes('github.com')) {
    // Replace https://github.com/ with https://${GITHUB_TOKEN}@github.com/
    cloneUrl = repoUrl.replace('https://github.com/', `https://${process.env.GITHUB_TOKEN}@github.com/`);
    console.log(`✓ Using authenticated clone URL for private repo`);
  }
  
  await sandbox.process.executeCommand(`git clone ${cloneUrl} ${projectDir}`, rootDir);
  await sandbox.process.executeCommand("npm install", projectDir, {}, 300000);
  return { sandboxId, projectDir };
}

// CLI
async function main() {
  const prompt = process.argv.slice(2).join(" ") || "Create a hello world app";

  try {
    await generateWithSnack(prompt);
  } catch (error) {
    console.error("\n❌ ERROR:", error);
    process.exit(1);
  }
}

main();
