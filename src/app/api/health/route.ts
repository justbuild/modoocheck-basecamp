import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { apiError } from "@/lib/http";

/** Basecamp 서버와 자체 DB가 살아 있는지. 모두출첵 연결 상태는 로그인 후 /api/connection이 알려 준다. */
export async function GET() {
  try {
    getDb().run(sql`select 1`);
    return NextResponse.json({ status: "ready", database: { connected: true } });
  } catch (error) {
    return apiError(error);
  }
}
