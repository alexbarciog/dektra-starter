import { NextRequest } from "next/server";
import { query } from "@anthropic-ai/claude-code";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, conversationHistory, snackId } = body;

    console.log("[Update Snack API] Received request");
    console.log("[Update Snack API] Prompt length:", prompt?.length);
    console.log("[Update Snack API] Has snackId:", !!snackId);
    console.log("[Update Snack API] Conversation history length:", conversationHistory?.length);

    if (!prompt || !snackId) {
      return new Response(
        JSON.stringify({ error: "Prompt and Snack ID are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Log first 200 chars of prompt for debugging
    console.log("[Update Snack API] Prompt preview:", prompt.substring(0, 200));

    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    // Start async generation with a stable, named function (no IIFE/microtasks)
    const runUpdate = async () => {
      let systemPromptStr = "";
      let userPromptStr = "";
      // Shared sanitizer for both main and retry paths
      const sanitizeAndParseJson = (rawText: string): any => {
        if (!rawText) throw new Error("Empty response from Claude.");
        let s = String(rawText);
        // Strip code fences if present
        s = s.replace(/^```json\s*/i, "").replace(/^```\s*/i, "");
        s = s.replace(/```\s*$/i, "");
        // Normalize smart quotes
        s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
        // Extract first balanced JSON object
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
      };
      try {
        // Send brief status (auto-hide after 1.5s)
        const statusPayload = JSON.stringify({
          type: "status",
          message: "🔍 Analyzing request...",
          autoHide: true,
          duration: 1500
        });
        await writer.write(encoder.encode("data: " + statusPayload + "\n\n"));

        // Fetch current Snack code so AI can see what to fix
        let currentCode = "";
        try {
          console.log(`[Update Snack API] Fetching current code for Snack: ${snackId}`);
          const snackFetchResponse = await fetch(`https://exp.host/--/api/v2/snack/${snackId}`, {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
            }
          });

          if (snackFetchResponse.ok) {
            const snackData = await snackFetchResponse.json();
            currentCode = snackData.code?.["App.js"]?.contents || snackData.code?.["App.tsx"]?.contents || "";
            console.log("[Update Snack API] Current code fetched successfully");
          } else {
            console.log("[Update Snack API] Could not fetch current code, will proceed without it");
          }
        } catch (fetchError) {
          const fetchErrMsg = (fetchError as any)?.message || String(fetchError);
          console.error("[Update Snack API] Error fetching current code:", fetchErrMsg);
          // Continue without current code
        }

        // Build conversation context for Claude
        const conversationContext = conversationHistory
          .map((msg: any) => `${msg.role}: ${msg.content}`)
          .join('\n\n');

        // Escape dynamic content to be safely embedded inside template literals
        const escapeForTemplateLiteral = (input: string): string =>
          input
            .replace(/`/g, "\\`")
            .replace(/\$\{/g, "\\${");

        // Use a smarter approach: Make Claude identify what to change, then apply precise edits
        systemPromptStr = [
          'You are Claude Code, an expert AI coding assistant. Apply strictly minimal diffs to satisfy the user\'s request. Never regenerate or restructure working code.',
          '',
          'Approach:',
          '1. READ the current code carefully',
          '2. IDENTIFY the smallest possible change to achieve the goal',
          '3. MODIFY only the necessary lines',
          '4. PRESERVE all existing structure, identifiers, and behavior',
          '',
          'Hard constraints:',
          '- NO full rewrites',
          '- Prefer editing existing files; avoid adding new files unless absolutely necessary.',
          '- Do NOT rename components, functions, or props',
          '- For styling, change only specific style values that are relevant',
          '- For user asking for edits, edit only the code that is relevant to the edit',
          '- DO NOT remove components if they are working and the user is not explicitly asking to remove them',
          '- For copy changes, edit only the text literals',
          '- Only change styles if explicitly asked; otherwise preserve the current look & feel',
          '- For bug fixes, change only the lines related to the bug',
          '',
          'Output format (JSON only, no markdown, no commentary):',
          '{ "files": { "App.js": "<complete file contents>" }, "summary": "<one sentence summary>" }'
        ].join('\n');

        userPromptStr = "";

        if (!currentCode) {
          // First generation - create from scratch
          const safeUserPrompt = escapeForTemplateLiteral(prompt);
          const safeConversation = escapeForTemplateLiteral(conversationContext);
          userPromptStr = [
            'USER REQUEST:',
            safeUserPrompt,
            '',
            'CONVERSATION HISTORY:',
            safeConversation,
            '',
            'TASK: Create a new React Native app from scratch.',
            '',
            'REQUIREMENTS:',
            '✓ Import React and hooks: import React, { useState } from \'react\';',
            '✓ Import React Native components: import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from \'react-native\';',
            '✓ ONE default export: export default function App() { ... }',
            '✓ SafeAreaView as root with style={{flex: 1}}',
            '✓ Use StyleSheet.create() for styles',
            '✓ NO TypeScript, NO types, NO interfaces',
            '✓ Code must be syntactically perfect',
            '',
            'Output ONLY a JSON object of the form:',
            '{ "files": { "App.js": "<complete file contents>" }, "summary": "<one sentence summary>" }',
            'NO explanations. NO markdown.'
          ].join('\n');
        } else {
          // Update existing code - be precise
          const safeCurrent = escapeForTemplateLiteral(currentCode);
          const safeConversation2 = escapeForTemplateLiteral(conversationContext);
          const safeUserPrompt2 = escapeForTemplateLiteral(prompt);
          userPromptStr = [
            'CURRENT APP CODE (WORKING):',
            '----- CODE START -----',
            safeCurrent,
            '----- CODE END -----',
            '',
            'CONVERSATION HISTORY:',
            safeConversation2,
            '',
            'USER\'S REQUEST:',
            safeUserPrompt2,
            '',
            'CRITICAL INSTRUCTIONS:',
            '1. Identify EXACTLY what\'s broken or what needs to change',
            '2. Make ONLY the minimal changes needed to fix it',
            '3. PRESERVE all existing working code and structure',
            '4. Edit App.js ONLY; do not add or rename files',
            '',
            'If the user reported an error:',
            '- Find the exact line causing the error',
            '- Fix ONLY that specific issue',
            '- Don\'t change unrelated code',
            '',
            'If the user wants a feature:',
            '- Add ONLY the new feature',
            '- Don\'t modify existing working features',
            '',
            'If the user wants styling changes:',
            '- Update ONLY the relevant style values',
            '- Don\'t touch other styles',
            '',
            'Examples:',
            '- Missing import: add only the required import line',
            '- Change button color to blue: change the specific StyleSheet backgroundColor value',
            '',
            'Return ONLY a JSON object (no markdown, no commentary):',
            '{ "files": { "App.js": "<complete file contents with minimal, targeted edits>" }, "summary": "<one sentence summary>" }',
            'Ensure:',
            '✓ All imports are present',
            '✓ All functions are defined',
            '✓ JSX is valid',
            '✓ StyleSheet is complete',
            '✓ Code is syntactically perfect'
          ].join('\n');
        }

        console.log("[Update Snack API] Starting SDK tool run (direct code edits)...");

        // Prepare a local working directory for SDK in-place edits
        const fsMod = await import('fs');
        const pathMod = await import('path');
        const generatedAppsDirSdk = pathMod.join(process.cwd(), 'generated-apps');
        try { fsMod.mkdirSync(generatedAppsDirSdk, { recursive: true }); } catch {}
        const sdkTargetDir = pathMod.join(generatedAppsDirSdk, String(Date.now()));
        try { fsMod.mkdirSync(sdkTargetDir, { recursive: true }); } catch {}
        const sdkAppPath = pathMod.join(sdkTargetDir, 'App.js');
        // Seed baseline code for SDK to edit (from current Snack or minimal RN stub)
        const baselineCode = currentCode || [
          "import React from 'react';",
          "import { SafeAreaView, View, Text, StyleSheet } from 'react-native';",
          "export default function App() {",
          "  return (",
          "    <SafeAreaView style={{ flex: 1 }}>",
          "      <View style={styles.container}>",
          "        <Text>App baseline</Text>",
          "      </View>",
          "    </SafeAreaView>",
          "  );",
          "}",
          "const styles = StyleSheet.create({ container: { flex: 1, alignItems: 'center', justifyContent: 'center' } });"
        ].join('\n');
        try { fsMod.writeFileSync(sdkAppPath, baselineCode, 'utf8'); } catch {}

        // Primary path: stream via Claude Code SDK working directly on the codebase
        try {
          const sdkPrompt = [
            prompt,
            '',
            'STYLE & UX REQUIREMENTS:',
            '- Deliver a complete, nice-looking feature for the request.',
            '- Use React Native components only (View, Text, TouchableOpacity, SafeAreaView, StyleSheet). No HTML.',
            '- Apply a modern mobile UI: glassmorphism (subtle bg translucency), soft gradients, depth with shadows, rounded corners, spacing.',
            '- Keep typography consistent; use readable sizes and weights; avoid dense blocks.',
            '- Ensure light/dark contrast and accessible tap targets.',
            '',
            'EDITING RULES (CRITICAL):',
            '- Make minimal, in-place edits to the EXISTING codebase. Do NOT scaffold a new app.',
            '- Prefer precise, surgical edits; if multiple files are involved, edit them minimally.',
            '- Preserve working code, identifiers, imports, and structure.',
            '- Do NOT add new top-level projects or reinitialize anything.',
            '- Locate the MOST relevant existing files (screens/components) using LS/Glob and edit them in place.',
            '',
            'If you need additional small components, define them in the same file or add minimal StyleSheet entries. Keep changes focused.',
          ].join('\n');

          for await (const message of query({
            prompt: sdkPrompt,
            options: {
              maxTurns: 10,
              allowedTools: [
                "Read","Write","Edit","MultiEdit","Bash","LS","Glob","Grep","WebSearch","WebFetch"
              ]
            }
          })) {
            await writer.write(encoder.encode("data: " + JSON.stringify(message) + "\n\n"));
          }

          // After SDK edits, try creating a Snack from the edited local file
          let editedCode = '';
          try { editedCode = fsMod.readFileSync(sdkAppPath, 'utf8'); } catch {}
          if (editedCode) {
            const snackPayloadFromSdk = {
              manifest: {
                name: `Updated App`,
                description: `Updated via SDK in-place edits`,
                sdkVersion: "54.0.0"
              },
              code: {
                "App.js": { type: 'CODE', contents: editedCode }
              },
              dependencies: { "expo": "~54.0.0" }
            } as any;

            try {
              const createResponse = await fetch(`https://exp.host/--/api/v2/snack/save`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(snackPayloadFromSdk)
              });
              if (!createResponse.ok) {
                const errorText = await createResponse.text();
                throw new Error(`Failed to create Snack from SDK edits: ${createResponse.status} ${errorText.slice(0, 300)}`);
              }
              const createResult = await createResponse.json();
              const newId = createResult.id || createResult.hash_id || createResult.hashId || createResult.slug;
              if (newId) {
                const snackUrlSdk = `https://snack.expo.dev/${newId}`;
                const qrCodeUrlSdk = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrlSdk)}&size=400`;
                await writer.write(encoder.encode("data: " + JSON.stringify({ type: 'final_summary', message: 'Done! I applied your edits and created a new preview.' }) + "\n\n"));
                await writer.write(encoder.encode("data: " + JSON.stringify({ type: 'complete', snackUrl: snackUrlSdk, qrCodeUrl: qrCodeUrlSdk }) + "\n\n"));
                await writer.write(encoder.encode("data: [DONE]\n\n"));
                return; // SDK path succeeded; no need for JSON-based path
              }
            } catch (sdkSnackErr) {
              console.error('[Update Snack API] Snack create from SDK edits failed:', (sdkSnackErr as any)?.message || String(sdkSnackErr));
              // Fall through to JSON-based path
            }
          }
        } catch (sdkPrimaryErr) {
          console.error("[Update Snack API] SDK Primary Error:", (sdkPrimaryErr as any)?.message || String(sdkPrimaryErr));
          // Continue to JSON-based path to materialize a Snack even if SDK stream fails
        }

        console.log("[Update Snack API] SDK path did not produce a Snack. Falling back to JSON-based generation...");
        const codeGenResponse = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.ANTHROPIC_API_KEY!,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 4096,
            system: systemPromptStr,
            // Note: response_format unsupported on this API version; rely on system prompt + sanitizer
            messages: [{
              role: "user",
              content: [{ type: "text", text: userPromptStr }]
            }],
          }),
        });

        if (!codeGenResponse.ok) {
          const errTxt = await codeGenResponse.text();
          throw new Error(`Anthropic API error ${codeGenResponse.status}: ${errTxt.slice(0, 500)}`);
        }
        const codeGenData = await codeGenResponse.json();
        const parts = Array.isArray(codeGenData?.content) ? codeGenData.content : [];
        const firstPart = parts?.[0] || {};
        const hasJson = typeof firstPart?.json !== 'undefined';
        const joinedText = parts.map((p: any) => p?.text).filter(Boolean).join('\n');
        let raw = hasJson ? JSON.stringify(firstPart.json) : (joinedText || "");
        if (!raw) {
          throw new Error(`Empty response from Claude. Raw response: ${JSON.stringify(codeGenData).slice(0, 800)}`);
        }

        // (sanitizer defined above)

        const parsed = hasJson ? firstPart.json : sanitizeAndParseJson(raw);
        const files: Record<string, string> = parsed.files || {};
        let code = files["App.js"] || files["App.tsx"] || "";
        let summary = parsed.summary || "Your app has been updated.";

        // Extract thinking/analysis for logging (optional placeholder)
        const analysis = "Claude analyzed and proposed changes";

        console.log("[Update Snack API] ===== CLAUDE'S RESPONSE =====");
        console.log(raw.substring(0, 500));
        console.log("[Update Snack API] ================================");

        // Helpers used for similarity check (declared before use)
        const levenshtein = (str1: string, str2: string): number => {
          const matrix: number[][] = [];
          for (let i = 0; i <= str2.length; i++) {
            matrix[i] = [i];
          }
          for (let j = 0; j <= str1.length; j++) {
            matrix[0][j] = j;
          }
          for (let i = 1; i <= str2.length; i++) {
            for (let j = 1; j <= str1.length; j++) {
              if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
              } else {
                matrix[i][j] = Math.min(
                  matrix[i - 1][j - 1] + 1,
                  matrix[i][j - 1] + 1,
                  matrix[i - 1][j] + 1
                );
              }
            }
          }
          return matrix[str2.length][str1.length];
        };

        const calculateSimilarity = (str1: string, str2: string): number => {
          const longer = str1.length > str2.length ? str1 : str2;
          const shorter = str1.length > str2.length ? str2 : str1;
          if (longer.length === 0) return 100;
          const editDistance = levenshtein(longer, shorter);
          return ((longer.length - editDistance) / longer.length) * 100;
        };

        // Log what changed
        if (currentCode) {
          const oldLines = currentCode.split('\n').length;
          const newLines = code.split('\n').length;
          console.log(`[Update Snack API] Code length: ${currentCode.length} → ${code.length}`);
          console.log(`[Update Snack API] Lines: ${oldLines} → ${newLines}`);

          // Check if it's a complete rewrite or targeted change
          const similarity = calculateSimilarity(currentCode, code);
          console.log(`[Update Snack API] Similarity: ${similarity.toFixed(1)}%`);

          if (similarity < 50) {
            console.warn("[Update Snack API] ⚠️  WARNING: Code was completely rewritten! (< 50% similar)");
          } else if (similarity > 90) {
            console.log("[Update Snack API] ✓ Minimal changes made (> 90% similar)");
          } else {
            console.log("[Update Snack API] ✓ Targeted changes made");
          }
        }

        


        // Aggressive markdown cleanup
        code = code.replace(/```typescript\n?/g, "")
                   .replace(/```tsx\n?/g, "")
                   .replace(/```javascript\n?/g, "")
                   .replace(/```jsx\n?/g, "")
                   .replace(/```js\n?/g, "")
                   .replace(/```\n?/g, "")
                   .trim();

        console.log("[Update Snack API] ===== GENERATED CODE (first 500 chars) =====");
        console.log(code.substring(0, 500));
        console.log("[Update Snack API] ===== Total code length:", code.length, "=====");

        // Basic validation
        if (!code || !code.includes('export default')) {
          console.error("[Update Snack API] ERROR: Generated code missing 'export default'");
          throw new Error("Generated code is invalid - missing default export");
        }
        if (!code.includes('import React')) {
          console.error("[Update Snack API] ERROR: Generated code missing React import");
          throw new Error("Generated code is invalid - missing React import");
        }
        if (!code.includes('from \'react-native\'')) {
          console.error("[Update Snack API] ERROR: Generated code missing react-native imports");
          throw new Error("Generated code is invalid - missing react-native imports");
        }

        console.log("[Update Snack API] ✓ Code validation passed");

        // Generate a conversational summary only if Claude didn't provide one
        const lowerPrompt = prompt.toLowerCase();
        if (!summary) {
          if (lowerPrompt.includes('error') || lowerPrompt.includes('fix') || lowerPrompt.includes('bug')) {
            summary = "I've analyzed and fixed the error in your app. The code should now work properly!";
          } else if (lowerPrompt.includes('change') || lowerPrompt.includes('update') || lowerPrompt.includes('modify')) {
            summary = "Done! I've updated your app with the changes you requested.";
          } else if (lowerPrompt.includes('add') || lowerPrompt.includes('create')) {
            summary = "Great! I've added that feature to your app.";
          } else if (lowerPrompt.includes('remove') || lowerPrompt.includes('delete')) {
            summary = "Done! I've removed that from your app.";
          } else if (lowerPrompt.includes('color') || lowerPrompt.includes('style')) {
            summary = "Perfect! I've updated the styling as you requested.";
          } else {
            summary = "All done! Your app has been updated.";
          }
        }

        // Save files to local generated-apps folder (multi-file)
        const fs = await import('fs');
        const path = await import('path');

        // Find the existing generated-apps folder for this snackId
        const generatedAppsDir = path.join(process.cwd(), 'generated-apps');
        let targetDir = '';

        try {
          const dirs = fs.readdirSync(generatedAppsDir);
          // Use the most recent directory (highest timestamp)
          const sortedDirs = dirs.sort((a, b) => parseInt(b) - parseInt(a));
          if (sortedDirs.length > 0) {
            targetDir = path.join(generatedAppsDir, sortedDirs[0]);
            const entries = Object.entries(files);
            for (const [rel, contents] of entries) {
              const fixedRel = rel.endsWith('.tsx') ? rel.replace(/\.tsx$/i, '.js') : rel;
              const fixedContents = rel.endsWith('.tsx') ? contents.replace(/\.tsx/g, '.js') : contents;
              const out = path.join(targetDir, fixedRel);
              fs.mkdirSync(path.dirname(out), { recursive: true });
              fs.writeFileSync(out, fixedContents);
            }
            console.log(`[Update Snack API] Saved ${entries.length} file(s) to ${targetDir}`);
          }
        } catch (fsError: any) {
          console.error("[Update Snack API] Error saving to local folder:", fsError.message);
          // Continue even if local save fails
        }

        // Update Snack using the save API
        const snackPayload = {
          manifest: {
            name: `Updated App`,
            description: summary || `Updated: ${prompt}`,
            sdkVersion: "54.0.0"
          },
          code: Object.fromEntries(
            Object.entries(files).map(([rel, contents]) => {
              const key = rel.endsWith('.tsx') ? rel.replace(/\.tsx$/i, '.js') : rel;
              const fixed = rel.endsWith('.tsx') ? contents.replace(/\.tsx/g, '.js') : contents;
              return [key, { type: 'CODE', contents: fixed }];
            })
          ),
          // Let Snack resolve core deps; only specify expo (and any extras if you later add them)
          dependencies: {
            "expo": "~54.0.0"
          }
        };

        // Create a NEW Snack with the updated code (Expo doesn't support REST API updates reliably)
        console.log("[Update Snack API] Creating new Snack with updated code...");
        let newSnackId = snackId;
        let snackUrl = `https://snack.expo.dev/${snackId}`;
        let qrCodeUrl = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrl)}&size=400`;

        try {
          const createResponse = await fetch(`https://exp.host/--/api/v2/snack/save`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(snackPayload)
          });

          if (!createResponse.ok) {
            const errorText = await createResponse.text();
            console.error("[Update Snack API] Failed to create new Snack:", errorText.substring(0, 500));
            throw new Error(`Failed to create Snack: ${createResponse.status}`);
          }

          const createResult = await createResponse.json();
          newSnackId = createResult.id || createResult.hash_id || createResult.hashId || createResult.slug;

          if (!newSnackId) {
            console.error("[Update Snack API] Full response:", JSON.stringify(createResult));
            throw new Error("No Snack ID found in response");
          }

          snackUrl = `https://snack.expo.dev/${newSnackId}`;
          qrCodeUrl = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrl)}&size=400`;

          console.log("[Update Snack API] New Snack created successfully:", snackUrl);
        } catch (createError) {
          const createErrMsg = (createError as any)?.message || String(createError);
          console.error("[Update Snack API] Error creating new Snack:", createErrMsg);
          throw createError;
        }

        // Send final summary (persistent message)
        const finalSummaryPayload = JSON.stringify({ type: "final_summary", message: summary });
        await writer.write(encoder.encode("data: " + finalSummaryPayload + "\n\n"));

        const completePayload = JSON.stringify({ type: "complete", snackUrl, qrCodeUrl });
        await writer.write(encoder.encode("data: " + completePayload + "\n\n"));

        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch (error) {
        const errMsg = (error as any)?.message || String(error);
        console.error("[Update Snack API] Error:", errMsg);

        // Surface a brief status and attempt a single self-heal retry by informing Claude of the error
        const retryStatus = JSON.stringify({
          type: "status",
          message: "⚠️ Encountered an error. Adjusting and retrying...",
          autoHide: true,
          duration: 2000
        });
        await writer.write(encoder.encode("data: " + retryStatus + "\n\n"));

        try {
          const retryUserPrompt = [
            userPromptStr,
            '',
            'PREVIOUS ERROR CONTEXT (for you to adapt output):',
            errMsg,
            '',
            'CRITICAL: Return STRICT JSON matching the required schema. No markdown, no commentary.'
          ].join('\n');

          const retryResponse = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": process.env.ANTHROPIC_API_KEY!,
              "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
              model: "claude-sonnet-4-20250514",
              max_tokens: 4096,
              system: systemPromptStr,
              // Note: response_format unsupported on this API version; rely on system prompt + sanitizer
              messages: [{ role: "user", content: [{ type: "text", text: retryUserPrompt }] }],
            }),
          });

          if (!retryResponse.ok) {
            const errTxt = await retryResponse.text();
            throw new Error(`Anthropic API error (retry) ${retryResponse.status}: ${errTxt.slice(0, 500)}`);
          }
          const retryData = await retryResponse.json();
          const retryParts = Array.isArray(retryData?.content) ? retryData.content : [];
          const retryFirstPart = retryParts?.[0] || {};
          const retryHasJson = typeof retryFirstPart?.json !== 'undefined';
          const retryJoinedText = retryParts.map((p: any) => p?.text).filter(Boolean).join('\n');
          let retryRaw = retryHasJson ? JSON.stringify(retryFirstPart.json) : (retryJoinedText || "");
          if (!retryRaw) {
            throw new Error(`Empty response from Claude (retry). Raw response: ${JSON.stringify(retryData).slice(0, 800)}`);
          }

          const tryParseJsonRetry = (input: string): any => {
            // Reuse the same sanitizer from above scope
            return (sanitizeAndParseJson as any)(input);
          };

          const parsedRetry = retryHasJson ? retryFirstPart.json : tryParseJsonRetry(retryRaw);
          const filesRetry: Record<string, string> = parsedRetry.files || {};
          let codeRetry = filesRetry["App.js"] || filesRetry["App.tsx"] || "";
          let summaryRetry = parsedRetry.summary || "Your app has been updated.";

          codeRetry = codeRetry.replace(/```typescript\n?/g, "")
                               .replace(/```tsx\n?/g, "")
                               .replace(/```javascript\n?/g, "")
                               .replace(/```jsx\n?/g, "")
                               .replace(/```js\n?/g, "")
                               .replace(/```\n?/g, "")
                               .trim();

          if (!codeRetry || !codeRetry.includes('export default')) {
            throw new Error("Generated code is invalid on retry - missing default export");
          }
          if (!codeRetry.includes('import React')) {
            throw new Error("Generated code is invalid on retry - missing React import");
          }
          if (!codeRetry.includes("from 'react-native'")) {
            throw new Error("Generated code is invalid on retry - missing react-native imports");
          }

          // Save locally (best-effort)
          try {
            const fs = await import('fs');
            const path = await import('path');
            const generatedAppsDir = path.join(process.cwd(), 'generated-apps');
            let targetDir = '';
            const dirs = fs.readdirSync(generatedAppsDir);
            const sortedDirs = dirs.sort((a, b) => parseInt(b) - parseInt(a));
            if (sortedDirs.length > 0) {
              targetDir = path.join(generatedAppsDir, sortedDirs[0]);
              const entries = Object.entries(filesRetry);
              for (const [rel, contents] of entries) {
                const fixedRel = rel.endsWith('.tsx') ? rel.replace(/\.tsx$/i, '.js') : rel;
                const fixedContents = rel.endsWith('.tsx') ? contents.replace(/\.tsx/g, '.js') : contents;
                const out = path.join(targetDir, fixedRel);
                fs.mkdirSync(path.dirname(out), { recursive: true });
                fs.writeFileSync(out, fixedContents);
              }
            }
          } catch {}

          // Create new Snack with retry code
          const snackPayloadRetry = {
            manifest: {
              name: `Updated App`,
              description: summaryRetry || `Updated: ${prompt}`,
              sdkVersion: "54.0.0"
            },
            code: Object.fromEntries(
              Object.entries(filesRetry).map(([rel, contents]) => {
                const key = rel.endsWith('.tsx') ? rel.replace(/\.tsx$/i, '.js') : rel;
                const fixed = rel.endsWith('.tsx') ? contents.replace(/\.tsx/g, '.js') : contents;
                return [key, { type: 'CODE', contents: fixed }];
              })
            ),
            dependencies: { "expo": "~54.0.0" }
          } as any;

          let newSnackIdRetry = snackId;
          let snackUrlRetry = `https://snack.expo.dev/${snackId}`;
          let qrCodeUrlRetry = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrlRetry)}&size=400`;

          const createResponseRetry = await fetch(`https://exp.host/--/api/v2/snack/save`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(snackPayloadRetry)
          });
          if (!createResponseRetry.ok) {
            const errorText = await createResponseRetry.text();
            console.error("[Update Snack API] Retry: Failed to create Snack:", errorText.substring(0, 500));
            throw new Error(`Failed to create Snack on retry: ${createResponseRetry.status}`);
          }
          const createResultRetry = await createResponseRetry.json();
          newSnackIdRetry = createResultRetry.id || createResultRetry.hash_id || createResultRetry.hashId || createResultRetry.slug;
          if (!newSnackIdRetry) {
            throw new Error("No Snack ID found in response on retry");
          }
          snackUrlRetry = `https://snack.expo.dev/${newSnackIdRetry}`;
          qrCodeUrlRetry = `https://qr.expo.dev/snack-qr?url=${encodeURIComponent(snackUrlRetry)}&size=400`;

          // Send final summary and complete (retry success)
          await writer.write(encoder.encode("data: " + JSON.stringify({ type: 'final_summary', message: summaryRetry }) + "\n\n"));
          await writer.write(encoder.encode("data: " + JSON.stringify({ type: 'complete', snackUrl: snackUrlRetry, qrCodeUrl: qrCodeUrlRetry }) + "\n\n"));
          await writer.write(encoder.encode("data: [DONE]\n\n"));
        } catch (retryError) {
          const retryErrMsg = (retryError as any)?.message || String(retryError);
          console.error("[Update Snack API] Retry Error:", retryErrMsg);
          // Also send a friendly summary so Normal mode shows something meaningful
          const friendly = "I hit an internal error while applying your edit. I shared the error details with my coder and will adapt the next attempt. Please tweak your request or try again.";
          await writer.write(encoder.encode("data: " + JSON.stringify({ type: 'final_summary', message: friendly }) + "\n\n"));
          const errorPayload = JSON.stringify({ type: "error", message: `${errMsg} | Retry: ${retryErrMsg}` });
          await writer.write(encoder.encode("data: " + errorPayload + "\n\n"));
          
          // Fallback: stream via Claude Code SDK using ONLY the user's prompt.
          // If there was an error, include it as plain text context (no JSON),
          // and ask for minimal in-place edits (no full rewrites).
          try {
            const sdkPrompt = [
              prompt,
              '',
              'STYLE & UX REQUIREMENTS:',
              '- Deliver a complete, nice-looking feature for the request.',
              '- Use React Native components only (View, Text, TouchableOpacity, SafeAreaView, StyleSheet). No HTML.',
              '- Apply a modern mobile UI: glassmorphism (subtle bg translucency), soft gradients, depth with shadows, rounded corners, spacing.',
              '- Keep typography consistent; use readable sizes and weights; avoid dense blocks.',
              '- Ensure light/dark contrast and accessible tap targets.',
              '',
              'EDITING RULES (CRITICAL):',
              '- Make minimal, in-place edits to the EXISTING codebase. Do NOT scaffold a new app.',
              '- Prefer precise, surgical edits; if multiple files are involved, edit them minimally.',
              '- Preserve working code, identifiers, imports, and structure.',
              '- Do NOT add new top-level projects or reinitialize anything.',
              '- Locate the MOST relevant existing files (screens/components) using LS/Glob and edit them in place.',
              '',
              errMsg ? `Previous error (for your awareness): ${errMsg}` : ''
            ].join('\n');

            for await (const message of query({
              prompt: sdkPrompt,
              options: {
                maxTurns: 10,
                allowedTools: [
                  "Read","Write","Edit","MultiEdit","Bash","LS","Glob","Grep","WebSearch","WebFetch"
                ]
              }
            })) {
              await writer.write(encoder.encode("data: " + JSON.stringify(message) + "\n\n"));
            }
            await writer.write(encoder.encode("data: [DONE]\n\n"));
          } catch (sdkErr) {
            const sdkMsg = (sdkErr as any)?.message || String(sdkErr);
            console.error("[Update Snack API] SDK Fallback Error:", sdkMsg);
            const sdkErrorPayload = JSON.stringify({ type: "error", message: `SDK fallback failed: ${sdkMsg}` });
            await writer.write(encoder.encode("data: " + sdkErrorPayload + "\n\n"));
            await writer.write(encoder.encode("data: [DONE]\n\n"));
          }
        }
      } finally {
        await writer.close();
      }
    }
    void runUpdate();

    return new Response(stream.readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });

  } catch (error) {
    const errMsg = (error as any)?.message || String(error);
    console.error("[Update Snack API] Error:", errMsg);
    return new Response(
      JSON.stringify({ error: errMsg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
