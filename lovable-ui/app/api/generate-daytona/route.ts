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
    
    if (!process.env.DAYTONA_API_KEY || !process.env.ANTHROPIC_API_KEY) {
      return new Response(
        JSON.stringify({ error: "Missing API keys" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
    
    console.log("[API] Starting Daytona generation for prompt:", prompt);
    
    // Create a streaming response
    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();
    
    // Start the async generation
    (async () => {
      try {
        // Use the generate-in-daytona.ts script
        const scriptPath = path.join(process.cwd(), "scripts", "generate-in-daytona.ts");

        // On Windows, we need to use the .cmd extension for npm commands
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
        let previewUrl = "";
        let expoTunnelUrl = "";
        let expoUrl = "";
        let metroUrl = "";
        let webPreviewUrl = "";
        let buffer = "";
        
        // Capture stdout
        child.stdout.on("data", async (data) => {
          const output = data.toString();
          console.log("[Script Output]:", output);
          buffer += output;
          const lines = buffer.split('\n');
          buffer = lines.pop() || ""; // Keep incomplete line in buffer

          for (const line of lines) {
            if (!line.trim()) continue;
            
            // Parse Claude messages
            if (line.includes('__CLAUDE_MESSAGE__')) {
              const jsonStart = line.indexOf('__CLAUDE_MESSAGE__') + '__CLAUDE_MESSAGE__'.length;
              try {
                const message = JSON.parse(line.substring(jsonStart).trim());
                await writer.write(
                  encoder.encode(`data: ${JSON.stringify({ 
                    type: "claude_message", 
                    content: message.content 
                  })}\n\n`)
                );
              } catch (e) {
                // Ignore parse errors
              }
            }
            // Parse tool uses
            else if (line.includes('__TOOL_USE__')) {
              const jsonStart = line.indexOf('__TOOL_USE__') + '__TOOL_USE__'.length;
              try {
                const toolUse = JSON.parse(line.substring(jsonStart).trim());
                await writer.write(
                  encoder.encode(`data: ${JSON.stringify({ 
                    type: "tool_use", 
                    name: toolUse.name,
                    input: toolUse.input 
                  })}\n\n`)
                );
              } catch (e) {
                // Ignore parse errors
              }
            }
            // Parse tool results
            else if (line.includes('__TOOL_RESULT__')) {
              // Skip tool results for now to reduce noise
              continue;
            }
            // Regular progress messages
            else {
              const output = line.trim();
              
              // Filter out internal logs
              if (output && 
                  !output.includes('[Claude]:') && 
                  !output.includes('[Tool]:') &&
                  !output.includes('__')) {
                
                // Send as progress
                await writer.write(
                  encoder.encode(`data: ${JSON.stringify({ 
                    type: "progress", 
                    message: output 
                  })}\n\n`)
                );
                
                // Extract sandbox ID
                const sandboxMatch = output.match(/Sandbox created: ([a-f0-9-]+)/);
                if (sandboxMatch) {
                  sandboxId = sandboxMatch[1];
                }
                
                // Extract preview URL
                const previewMatch = output.match(/Preview URL: (https:\/\/[^\s]+)/);
                if (previewMatch) {
                  previewUrl = previewMatch[1];
                }

                // Extract Expo tunnel URL
                const expoTunnelMatch = output.match(/__EXPO_TUNNEL_URL__\s+(exp:\/\/[^\s]+)/);
                if (expoTunnelMatch) {
                  expoTunnelUrl = expoTunnelMatch[1];
                  console.log("[API] Captured Expo tunnel URL:", expoTunnelUrl);
                }

                // Extract Expo URL (from Daytona preview)
                const expoUrlMatch = output.match(/__EXPO_URL__\s+(exp:\/\/[^\s]+)/);
                if (expoUrlMatch) {
                  expoUrl = expoUrlMatch[1];
                  console.log("[API] Captured Expo URL:", expoUrl);
                }

                // Extract Metro URL (web preview)
                const metroUrlMatch = output.match(/__METRO_URL__\s+(https:\/\/[^\s]+)/);
                if (metroUrlMatch) {
                  metroUrl = metroUrlMatch[1];
                  console.log("[API] Captured Metro URL:", metroUrl);
                }

                // Extract Web Preview URL (Expo web on port 19006)
                const webPreviewMatch = output.match(/__WEB_PREVIEW_URL__\s+(https:\/\/[^\s]+)/);
                if (webPreviewMatch) {
                  webPreviewUrl = webPreviewMatch[1];
                  console.log("[API] Captured Web Preview URL:", webPreviewUrl);
                }
              }
            }
          }
        });
        
        // Capture stderr
        child.stderr.on("data", async (data) => {
          const error = data.toString();
          console.error("[Daytona Error]:", error);

          // Send all stderr output to help with debugging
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
        
        // Send completion with all URLs
        if (previewUrl || expoTunnelUrl || expoUrl || metroUrl || webPreviewUrl) {
          await writer.write(
            encoder.encode(`data: ${JSON.stringify({
              type: "complete",
              sandboxId,
              previewUrl: webPreviewUrl || previewUrl || metroUrl || undefined,
              expoTunnelUrl: expoTunnelUrl || expoUrl || undefined
            })}\n\n`)
          );
          console.log(`[API] Generation complete.`);
          if (webPreviewUrl) console.log(`Web Preview URL: ${webPreviewUrl}`);
          if (previewUrl) console.log(`Preview URL: ${previewUrl}`);
          if (metroUrl) console.log(`Metro URL: ${metroUrl}`);
          if (expoTunnelUrl) console.log(`Expo Tunnel: ${expoTunnelUrl}`);
          if (expoUrl) console.log(`Expo URL: ${expoUrl}`);
        } else {
          throw new Error("Failed to get preview URLs");
        }
        
        // Send done signal
        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch (error: any) {
        console.error("[API] Error during generation:", error);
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
    console.error("[API] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}