import { NextRequest, NextResponse } from "next/server";
import { createExpoPreview } from "@/scripts/preview-in-daytona";
import { v4 as uuidv4 } from "uuid";

// Store active preview sessions (in production, use Redis or database)
const activeSessions = new Map<string, any>();

export async function POST(req: NextRequest) {
  try {
    const { projectFiles } = await req.json();

    if (!projectFiles || typeof projectFiles !== "object") {
      return NextResponse.json(
        { error: "projectFiles object is required" },
        { status: 400 }
      );
    }

    // Generate unique session ID
    const sessionId = uuidv4();

    console.log(`[Preview Start] Session ${sessionId} - Creating preview...`);

    // Create preview in Daytona
    const session = await createExpoPreview(projectFiles, sessionId);

    // Store session
    activeSessions.set(sessionId, session);

    // Set timeout to auto-cleanup after 15 minutes
    setTimeout(async () => {
      console.log(`[Auto-Cleanup] Session ${sessionId} - Stopping after timeout`);
      try {
        const { Daytona } = await import("@daytonaio/sdk");
        const daytona = new Daytona({
          apiKey: process.env.DAYTONA_API_KEY!,
        });
        await daytona.remove(session.sandboxId);
        activeSessions.delete(sessionId);
      } catch (error) {
        console.error(`[Auto-Cleanup] Error:`, error);
      }
    }, 15 * 60 * 1000); // 15 minutes

    return NextResponse.json({
      sessionId,
      sandboxId: session.sandboxId,
      tunnelUrl: session.tunnelUrl,
      qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(session.tunnelUrl)}`,
      logsStreamUrl: `/api/preview/logs?sessionId=${sessionId}`,
    });
  } catch (error: any) {
    console.error("[Preview Start] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to start preview" },
      { status: 500 }
    );
  }
}
