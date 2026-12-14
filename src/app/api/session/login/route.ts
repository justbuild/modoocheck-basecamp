import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { KeyAdminError, loginOwner } from "@/lib/key-admin";
import { apiError } from "@/lib/http";
import { createOwnerSession, deleteOwnerSession, SESSION_COOKIE } from "@/lib/session";

const inputSchema = z.object({
  account: z.string().trim().min(1).max(128),
  password: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  try {
    const input = inputSchema.parse(await request.json());
    const owner = await loginOwner(input.account, input.password);
    const cookieStore = await cookies();
    const previous = cookieStore.get(SESSION_COOKIE)?.value;
    if (previous) deleteOwnerSession(previous);
    const session = await createOwnerSession(input.account, owner.token, owner.expiresAt);
    cookieStore.set(SESSION_COOKIE, session.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: session.expiresAt,
      priority: "high",
    });
    return NextResponse.json({ account: input.account, expires_at: session.expiresAt.toISOString() });
  } catch (error) {
    // 로그인 거절(비밀번호 틀림, 선생님 계정)은 "세션 필요"가 아니라 그 사유를 그대로 보여준다.
    if (error instanceof KeyAdminError && error.status < 500) {
      return NextResponse.json({
        error: { code: error.code, cause: error.message, resolution: "모두출첵 원장 계정의 아이디와 비밀번호를 확인해 주세요." },
      }, { status: error.status });
    }
    return apiError(error);
  }
}
