// app/api/health/route.ts - Health check endpoint for Docker
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    // Basic health check - return 200 OK
    return NextResponse.json(
      { 
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { status: 'error', message: 'Health check failed' },
      { status: 503 }
    );
  }
}
