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

    console.log("[Simple API] Starting generation:", prompt);

    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    (async () => {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-simple.ts");
        const isWindows = process.platform === "win32";
        const npxCommand = isWindows ? "npx.cmd" : "npx";

        const child = spawn(npxCommand, ["tsx", scriptPath, prompt], {
          env: {
            ...process.env,
            DAYTONA_API_KEY: process.env.DAYTONA_API_KEY,
            ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
          },
          shell: isWindows,
        });

        let sandboxId = "";
        let expoUrl = "";
        let webUrl = "";
        let buffer = "";

        child.stdout.on("data", async (data) => {
          const output = data.toString();
          console.log("[Simple]:", output);
          buffer += output;
          const lines = buffer.split('\n');
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;

            await writer.write(
              encoder.encode(`data: ${JSON.stringify({
                type: "progress",
                message: line.trim()
              })}\n\n`)
            );

            const sandboxMatch = line.match(/Sandbox created: ([a-f0-9-]+)/);
            if (sandboxMatch) sandboxId = sandboxMatch[1];

            const expoMatch = line.match(/__EXPO_URL__\s+(exp:\/\/[^\s]+)/);
            if (expoMatch) expoUrl = expoMatch[1];

            const webMatch = line.match(/__WEB_PREVIEW_URL__\s+(https:\/\/[^\s]+)/);
            if (webMatch) webUrl = webMatch[1];
          }
        });

        child.stderr.on("data", async (data) => {
          console.error("[Simple Error]:", data.toString());
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "progress",
              message: data.toString().trim()
            })}\n\n`)
          );
        });

        await new Promise((resolve, reject) => {
          child.on("exit", (code) => code === 0 ? resolve(code) : reject(new Error(`Exit code ${code}`)));
          child.on("error", reject);
        });

        if (expoUrl || webUrl) {
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "complete",
              sandboxId,
              previewUrl: webUrl,
              expoTunnelUrl: expoUrl
            })}\n\n`)
          );
        } else {
          throw new Error("No preview URLs generated");
        }

        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch (error: any) {
        console.error("[Simple API] Error:", error);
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
    console.error("[Simple API] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
