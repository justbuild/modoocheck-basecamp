import { NextResponse } from "next/server";
import { allowCurrentIp } from "@/lib/connection";
import { apiError, unauthorized } from "@/lib/http";
import { currentOwnerSession } from "@/lib/session";

/**
 * 이 컴퓨터의 바뀐 인터넷 주소를 허용 IP에 등록한다.
 * 주소는 요청 본문으로 받지 않는다 — 모두출첵이 거절 응답에 적어 준 주소만 등록한다.
 */
export async function POST() {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    return NextResponse.json({ status: await allowCurrentIp(session) });
  } catch (error) {
    return apiError(error);
  }
}
