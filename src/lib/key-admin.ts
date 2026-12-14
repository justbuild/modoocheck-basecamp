import "server-only";

import { z } from "zod";
import { runtimeConfig } from "./env";

/**
 * 원장 로그인과 Open API 키 관리(발급·갱신·권한·허용 IP) 클라이언트.
 * 원장 로그인 세션(`x-access-token`, 길어도 6시간)으로만 부를 수 있고, 허용 IP 제한을 받지 않는다.
 * 공식 데이터는 여기로 부르지 않는다 — 그것은 open-api.ts의 일이다.
 * 계약: https://open-api.modoocheck.com/guide 의 "AI에게 키 관리 맡기기".
 */
const failureSchema = z.object({
  error: z.string().optional(),
  error_code: z.string().optional(),
});

const loginSchema = z.object({
  data: z.union([z.string().min(1), z.object({ token: z.string().min(1) })]),
});

const ownerSessionSchema = z.object({
  token: z.string().min(1),
  expires_at: z.string().min(1),
});

const keySchema = z.object({
  key_id: z.string(),
  key_prefix: z.string(),
  scopes: z.array(z.string()),
  allowed_ips: z.array(z.string()),
  state: z.string().optional(),
  suspensions: z.array(z.object({ id: z.union([z.string(), z.number()]) }).loose()).optional(),
}).loose();
export type OpenApiKey = z.infer<typeof keySchema>;

const keyInfoSchema = z.object({
  data: z.object({
    key: keySchema.nullable(),
    grantable_scopes: z.array(z.string()),
    consent_required_scopes: z.array(z.string()),
  }),
});
export type OpenApiKeyInfo = z.infer<typeof keyInfoSchema>["data"];

const issuedSchema = z.object({
  data: z.object({ api_key: z.string().min(1), key_prefix: z.string().min(1) }).loose(),
});

export class KeyAdminError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = "KeyAdminError";
  }
}

async function request(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.token) headers["x-access-token"] = options.token;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`${runtimeConfig().keyAdminBase}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new KeyAdminError("모두출첵 서버에 연결하지 못했습니다.", 502, "UPSTREAM_UNAVAILABLE");
  }
  const raw: unknown = await response.json().catch(() => null);
  const failed = raw !== null && typeof raw === "object" && (raw as { success?: unknown }).success === 0;
  if (!response.ok || failed) {
    const problem = failureSchema.safeParse(raw);
    throw new KeyAdminError(
      (problem.success && problem.data.error) || "모두출첵이 요청을 처리하지 못했습니다.",
      // 200으로 온 실패(success: 0)는 서버 장애가 아니라 요청이 거절된 것이다.
      response.ok ? 400 : response.status,
      (problem.success && problem.data.error_code) || "KEY_ADMIN_ERROR",
    );
  }
  return raw;
}

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new KeyAdminError("모두출첵 응답 형식이 올바르지 않습니다.", 502, "UPSTREAM_MALFORMED");
  return parsed.data;
}

/**
 * 원장 이메일·비밀번호로 로그인해 6시간짜리 원장 세션을 받는다.
 * 만료 없는 로그인 토큰은 세션으로 바꾸는 데만 쓰고 보관하지 않는다.
 */
export async function loginOwner(email: string, password: string): Promise<{ token: string; expiresAt: Date }> {
  const signedIn = parse(loginSchema, await request("POST", "/service/auth/login", { body: { email, password } })
    .catch((error: unknown) => {
      // 모두출첵은 틀린 아이디·비밀번호를 HTTP 500 + error_code "msg"(사용자 안내 문구)로 돌려준다.
      if (error instanceof KeyAdminError && (error.status < 500 || error.code === "msg")) {
        throw new KeyAdminError(error.message, 401, "OWNER_LOGIN_FAILED");
      }
      throw error;
    }));
  const loginToken = typeof signedIn.data === "string" ? signedIn.data : signedIn.data.token;
  const owner = parse(ownerSessionSchema, await request("POST", "/service/agent-auth/owner-session", { token: loginToken })
    .catch((error: unknown) => {
      if (error instanceof KeyAdminError && error.status < 500) {
        throw new KeyAdminError("원장 계정으로 로그인해 주세요. 선생님 계정으로는 쓸 수 없습니다.", 403, "ACTIVE_OWNER_REQUIRED");
      }
      throw error;
    }));
  const expiresAt = new Date(owner.expires_at);
  if (Number.isNaN(expiresAt.getTime())) {
    throw new KeyAdminError("모두출첵 응답 형식이 올바르지 않습니다.", 502, "UPSTREAM_MALFORMED");
  }
  return { token: owner.token, expiresAt };
}

export async function getKeyInfo(ownerToken: string): Promise<OpenApiKeyInfo> {
  return parse(keyInfoSchema, await request("GET", "/service/open-api-key", { token: ownerToken })).data;
}

/** 키 발급(계정당 1개). 응답의 api_key가 키 원문이며 다시 조회할 수 없다. */
export async function issueKey(ownerToken: string, input: { scopes: string[]; allowedIps: string[] }) {
  return parse(issuedSchema, await request("POST", "/service/open-api-key", {
    token: ownerToken,
    body: { scopes: input.scopes, allowed_ips: input.allowedIps, acknowledged_scopes: [] },
  })).data;
}

/** 옛 키를 바로 못 쓰게 하고 같은 권한·허용 IP로 새 키를 받는다. */
export async function renewKey(ownerToken: string) {
  return parse(issuedSchema, await request("POST", "/service/open-api-key/renew", { token: ownerToken })).data;
}

/**
 * 권한·허용 IP 바꾸기(키 원문은 그대로). 둘 다 "더하기"가 아니라 통째로 바꾸기다.
 * 경고가 필요한 권한을 새로 켤 때는 원장이 경고를 확인한 권한만 acknowledgedScopes에 넣는다.
 */
export async function updateKey(
  ownerToken: string,
  input: { scopes?: string[]; allowedIps?: string[]; acknowledgedScopes?: string[] },
): Promise<void> {
  await request("PATCH", "/service/open-api-key", {
    token: ownerToken,
    body: {
      ...(input.scopes ? { scopes: input.scopes } : {}),
      ...(input.allowedIps ? { allowed_ips: input.allowedIps } : {}),
      acknowledged_scopes: input.acknowledgedScopes ?? [],
    },
  });
}
