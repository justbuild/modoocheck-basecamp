import "server-only";

import { z } from "zod";
import { runtimeConfig } from "./env";

/**
 * 모두출첵 Open API 호출 클라이언트. 공식 데이터(학생·출결·원비·공지 등)를 부르는 유일한 지점이다.
 * 자격증명은 원장이 발급한 API 키 하나이며(`Authorization: Bearer`), 키가 허용한 권한과
 * 허용 IP 안에서만 동작한다. 명세: https://open-api.modoocheck.com/docs
 */
const successSchema = z.object({
  data: z.unknown(),
  page: z.object({ number: z.number(), size: z.number(), total: z.number() }).optional(),
});

const errorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
    request_id: z.string().optional(),
  }),
});

export class OpenApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "OpenApiError";
  }
}

export type OpenApiCall = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** `/students`처럼 `/v1` 뒤의 경로. */
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  /** 명세서에 "Idempotency-Key required"로 표시된 기능에 반드시 넣는 고유 문자열. */
  idempotencyKey?: string;
};

export type OpenApiResult = {
  /** 본문이 없는 응답(204)은 null. */
  data: unknown;
  page?: { number: number; size: number; total: number };
};

/** Open API를 호출하고 성공 응답을 돌려준다. 실패는 OpenApiError로 던진다. */
export async function callOpenApi(apiKey: string, call: OpenApiCall): Promise<OpenApiResult> {
  const url = new URL(`${runtimeConfig().openApiBase}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === null) continue;
    // 목록 조건은 쉼표로 구분해 보낸다(예: group_ids=1,2).
    url.searchParams.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${apiKey}`,
  };
  if (call.idempotencyKey) headers["idempotency-key"] = call.idempotencyKey;
  const init: RequestInit = {
    method: call.method,
    headers,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  };
  if (call.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(call.body);
  }

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new OpenApiError("모두출첵 서버에 연결하지 못했습니다.", 502, "UPSTREAM_UNAVAILABLE");
  }
  if (response.status === 204) return { data: null };

  const raw: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = errorSchema.safeParse(raw);
    if (!problem.success) {
      throw new OpenApiError("모두출첵 응답 형식이 올바르지 않습니다.", 502, "UPSTREAM_MALFORMED");
    }
    const { code, message, details, request_id: requestId } = problem.data.error;
    throw new OpenApiError(message || "모두출첵이 요청을 처리하지 못했습니다.", response.status, code, details, requestId);
  }
  const success = successSchema.safeParse(raw);
  if (!success.success) {
    throw new OpenApiError("모두출첵 응답 형식이 올바르지 않습니다.", 502, "UPSTREAM_MALFORMED");
  }
  return { data: success.data.data ?? null, page: success.data.page };
}
