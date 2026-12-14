import { NextResponse } from "next/server";
import { connectionStatus } from "@/lib/connection";
import { apiError, unauthorized } from "@/lib/http";
import { currentOwnerSession } from "@/lib/session";

/** 지금 모두출첵 연결 상태. 화면은 이 값으로 무엇을 안내할지 정한다. */
export async function GET() {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    return NextResponse.json({ status: await connectionStatus(session) });
  } catch (error) {
    return apiError(error);
  }
}
