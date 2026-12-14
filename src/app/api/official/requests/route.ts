import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, unauthorized } from "@/lib/http";
import { isOfficialOperation, officialOperation } from "@/lib/official-catalog";
import { runOfficialOperation } from "@/lib/official";
import { currentOwnerSession } from "@/lib/session";

const bodySchema = z.object({
  operation: z.string().min(1),
  request: z.unknown().optional(),
});

/**
 * 화면이 실행하는 공식 데이터 작업(조회/변경).
 * 허용 목록에 있는 작업만 연결된 API 키로 모두출첵 Open API를 호출하고 결과를 돌려준다.
 */
export async function POST(request: Request) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const body = bodySchema.parse(await request.json());
    if (!isOfficialOperation(body.operation)) {
      return NextResponse.json({
        error: {
          code: "OPERATION_NOT_ALLOWED",
          cause: "허용 목록에 없는 작업입니다.",
          resolution: "Basecamp 화면이 제공하는 작업만 요청할 수 있습니다.",
        },
      }, { status: 403 });
    }
    const input = officialOperation(body.operation).input.parse(body.request ?? {});
    const view = await runOfficialOperation(session, body.operation, input);
    return NextResponse.json(view, { status: 200 });
  } catch (error) {
    return apiError(error);
  }
}
