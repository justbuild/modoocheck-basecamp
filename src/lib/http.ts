import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ConnectionError } from "./connection";
import { KeyAdminError } from "./key-admin";
import { OpenApiError } from "./open-api";
import { describeOpenApiError } from "./open-api-messages";

/**
 * 오류를 화면이 쓰는 한 가지 모양으로 바꾼다: { error: { code, cause, resolution } }.
 * code는 프로그램 판단용, cause(무엇이 잘못됐는지)와 resolution(어떻게 하면 되는지)은 표시용이다.
 */
export function apiError(error: unknown) {
  if (error instanceof OpenApiError) {
    const guide = describeOpenApiError(error);
    return NextResponse.json({
      error: { code: error.code, cause: guide.cause, resolution: guide.resolution, request_id: error.requestId },
    }, { status: error.status });
  }
  if (error instanceof ConnectionError) {
    return NextResponse.json({
      error: { code: error.code, cause: error.message, resolution: error.resolution },
    }, { status: error.status });
  }
  if (error instanceof KeyAdminError) {
    // 원장 로그인 세션이 끝났으면(401) 다시 로그인해야 연결을 관리할 수 있다.
    if (error.status === 401) return unauthorized();
    return NextResponse.json({
      error: {
        code: error.code,
        cause: error.message,
        resolution: error.status >= 500
          ? "모두출첵 서버가 일시적으로 불안정할 수 있어요. 1~2분 뒤 다시 시도하고, 계속되면 모두출첵 고객센터(1522-5532)에 문의해 주세요."
          : "내용을 확인한 뒤 다시 시도해 주세요.",
      },
    }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json({
      error: {
        code: "INVALID_REQUEST",
        cause: "요청 형식이 올바르지 않습니다.",
        resolution: error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", "),
      },
    }, { status: 400 });
  }
  console.error("Basecamp API error", error);
  return NextResponse.json({
    error: {
      code: "INTERNAL_ERROR",
      cause: "요청을 처리하지 못했습니다.",
      resolution: "서버 설정과 로그를 확인하세요.",
    },
  }, { status: 500 });
}

export function unauthorized() {
  return NextResponse.json({
    error: {
      code: "SESSION_REQUIRED",
      cause: "원장 로그인이 필요합니다.",
      resolution: "로그인 후 다시 시도하세요.",
    },
  }, { status: 401 });
}
