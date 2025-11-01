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

    console.log("[Snack API] Starting generation:", prompt);

    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    (async () => {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-with-snack.ts");
        const isWindows = process.platform === "win32";
        const npxCommand = isWindows ? "npx.cmd" : "npx";

        const child = spawn(npxCommand, ["tsx", scriptPath, prompt], {
          env: {
            ...process.env,
            ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
          },
          shell: isWindows,
        });

        let snackUrl = "";
        let qrCodeUrl = "";
        let buffer = "";

        child.stdout.on("data", async (data) => {
          const output = data.toString();
          console.log("[Snack]:", output);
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

            const snackMatch = line.match(/__SNACK_URL__\s+(https:\/\/[^\s]+)/);
            if (snackMatch) snackUrl = snackMatch[1];

            const qrMatch = line.match(/__QR_CODE_URL__\s+(https:\/\/[^\s]+)/);
            if (qrMatch) qrCodeUrl = qrMatch[1];
          }
        });

        child.stderr.on("data", async (data) => {
          console.error("[Snack Error]:", data.toString());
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

        if (snackUrl) {
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "complete",
              snackUrl,
              qrCodeUrl
            })}\n\n`)
          );
        } else {
          throw new Error("No Snack URL generated");
        }

        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch (error: any) {
        console.error("[Snack API] Error:", error);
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
    console.error("[Snack API] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
