import { NextResponse } from "next/server";
import { z } from "zod";
import { connect } from "@/lib/connection";
import { apiError, unauthorized } from "@/lib/http";
import { currentOwnerSession } from "@/lib/session";

// renew: 이미 있는 키를 새 키로 바꾸는 데 원장이 동의했는지.
const bodySchema = z.object({ renew: z.boolean().default(false) }).strict();

/** 이 컴퓨터를 모두출첵과 연결한다(키 발급 또는 갱신 + 이 컴퓨터 주소 허용). */
export async function POST(request: Request) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json({ status: await connect(session, { renew: body.renew }) });
  } catch (error) {
    return apiError(error);
  }
}
