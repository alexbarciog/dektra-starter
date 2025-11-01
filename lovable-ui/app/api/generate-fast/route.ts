import { NextRequest } from "next/server";
import { spawn } from "child_process";
import path from "path";

export async function POST(req: NextRequest) {
  try {
    const { prompt } = await req.json();

    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Prompt is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    console.log("[Fast API] Starting generation for prompt:", prompt);

    // Create a streaming response
    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    // Start the async generation
    (async () => {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-fast.ts");
        const isWindows = process.platform === "win32";
        const npxCommand = isWindows ? "npx.cmd" : "npx";

        const child = spawn(npxCommand, ["tsx", scriptPath, prompt], {
          env: {
            ...process.env,
            DAYTONA_API_KEY: process.env.DAYTONA_API_KEY,
          },
          shell: isWindows,
        });

        let sandboxId = "";
        let expoUrl = "";
        let webPreviewUrl = "";
        let buffer = "";

        // Capture stdout
        child.stdout.on("data", async (data) => {
          const output = data.toString();
          console.log("[Fast Script]:", output);
          buffer += output;
          const lines = buffer.split('\n');
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;

            // Send progress
            await writer.write(
              encoder.encode(`data: ${JSON.stringify({
                type: "progress",
                message: line.trim()
              })}\n\n`)
            );

            // Extract sandbox ID
            const sandboxMatch = line.match(/Created: ([a-f0-9-]+)/);
            if (sandboxMatch) {
              sandboxId = sandboxMatch[1];
            }

            // Extract Expo URL
            const expoMatch = line.match(/__EXPO_URL__\s+(exp:\/\/[^\s]+)/);
            if (expoMatch) {
              expoUrl = expoMatch[1];
              console.log("[Fast API] Captured Expo URL:", expoUrl);
            }

            // Extract Web Preview URL
            const webMatch = line.match(/__WEB_PREVIEW_URL__\s+(https:\/\/[^\s]+)/);
            if (webMatch) {
              webPreviewUrl = webMatch[1];
              console.log("[Fast API] Captured Web URL:", webPreviewUrl);
            }
          }
        });

        // Capture stderr
        child.stderr.on("data", async (data) => {
          const error = data.toString();
          console.error("[Fast Script Error]:", error);
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "progress",
              message: error.trim()
            })}\n\n`)
          );
        });

        // Wait for process to complete
        await new Promise((resolve, reject) => {
          child.on("exit", (code) => {
            if (code === 0) {
              resolve(code);
            } else {
              reject(new Error(`Process exited with code ${code}`));
            }
          });

          child.on("error", reject);
        });

        // Send completion
        if (expoUrl || webPreviewUrl) {
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "complete",
              sandboxId,
              previewUrl: webPreviewUrl || undefined,
              expoTunnelUrl: expoUrl || undefined
            })}\n\n`)
          );
          console.log("[Fast API] Generation complete");
        } else {
          throw new Error("Failed to get preview URLs");
        }

        // Send done signal
        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch (error: any) {
        console.error("[Fast API] Error:", error);
        await writer.write(
          encoder.encode(`data: ${JSON.stringify({
            type: "error",
            message: error.message
          })}\n\n`)
        );
        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } finally {
        await writer.close();
      }
    })();

    return new Response(stream.readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });

  } catch (error: any) {
    console.error("[Fast API] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
