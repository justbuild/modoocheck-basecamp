import "server-only";

import { z } from "zod";

const runtimeSchema = z.object({
  // 모두출첵 Open API 호출 주소. 학생·출결 같은 공식 데이터는 전부 여기로만 부른다.
  BASECAMP_OPEN_API_BASE: z.string().url().default("https://open-api.modoocheck.com/v1"),
  // 원장 로그인과 Open API 키 관리(발급·허용 IP·권한)를 받는 주소. 공식 데이터 호출에는 쓰지 않는다.
  BASECAMP_KEY_ADMIN_BASE: z.string().url().default("https://prod-api.modoocheck.com"),
  BASECAMP_SESSION_KEY: z.string().min(43),
  DATABASE_FILENAME: z.string().regex(/^[A-Za-z0-9._-]+$/).default("basecamp.db"),
});

export type RuntimeConfig = {
  openApiBase: string;
  keyAdminBase: string;
  sessionKey: string;
  databasePath: string;
};

let cached: RuntimeConfig | undefined;

export function runtimeConfig(): RuntimeConfig {
  if (cached) return cached;
  const parsed = runtimeSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(
      `Basecamp runtime configuration is invalid: ${names}. ` +
        ".env.local의 값을 README의 \"환경 변수\" 표대로 채우세요.",
    );
  }
  cached = {
    openApiBase: parsed.data.BASECAMP_OPEN_API_BASE.replace(/\/+$/, ""),
    keyAdminBase: parsed.data.BASECAMP_KEY_ADMIN_BASE.replace(/\/+$/, ""),
    sessionKey: parsed.data.BASECAMP_SESSION_KEY,
    databasePath: `./data/${parsed.data.DATABASE_FILENAME}`,
  };
  return cached;
}
