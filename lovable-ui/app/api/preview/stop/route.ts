import { NextRequest, NextResponse } from "next/server";
import { Daytona } from "@daytonaio/sdk";

// In production, sync this with your session store (Redis, DB, etc.)
const activeSessions = new Map<string, any>();

export async function POST(req: NextRequest) {
  try {
    const { sessionId } = await req.json();

    if (!sessionId) {
      return NextResponse.json(
        { error: "sessionId is required" },
        { status: 400 }
      );
    }

    const session = activeSessions.get(sessionId);

    if (!session) {
      return NextResponse.json(
        { error: "Session not found or already stopped" },
        { status: 404 }
      );
    }

    console.log(`[Preview Stop] Session ${sessionId} - Stopping sandbox ${session.sandboxId}`);

    // Stop the Daytona sandbox
    const daytona = new Daytona({
      apiKey: process.env.DAYTONA_API_KEY!,
    });

    await daytona.remove(session.sandboxId);

    // Remove from active sessions
    activeSessions.delete(sessionId);

    console.log(`[Preview Stop] Session ${sessionId} - Stopped successfully`);

    return NextResponse.json({
      success: true,
      message: "Preview stopped and resources cleaned up",
    });
  } catch (error: any) {
    console.error("[Preview Stop] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to stop preview" },
      { status: 500 }
    );
  }
}
