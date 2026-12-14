import { NextResponse } from "next/server";
import { z } from "zod";
import { grantMissingScopes } from "@/lib/connection";
import { apiError, unauthorized } from "@/lib/http";
import { currentOwnerSession } from "@/lib/session";

// acknowledged: 원장이 화면에서 경고를 읽고 확인한 권한.
const bodySchema = z.object({ acknowledged: z.array(z.string().max(64)).max(20).default([]) }).strict();

/** 화면에 필요한데 키에 없는 권한을 켠다. */
export async function POST(request: Request) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json({ status: await grantMissingScopes(session, body.acknowledged) });
  } catch (error) {
    return apiError(error);
  }
}
