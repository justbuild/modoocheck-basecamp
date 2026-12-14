import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/** 원장 로그인·키 관리 클라이언트의 요청 조립과 응답 해석을 fetch mock으로 검증한다. */
const fetchMock = vi.fn();

beforeAll(() => {
  process.env.BASECAMP_SESSION_KEY = "k".repeat(43);
  process.env.BASECAMP_KEY_ADMIN_BASE = "https://core.test";
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => fetchMock.mockReset());

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

describe("loginOwner", () => {
  it("로그인 토큰을 6시간짜리 원장 세션으로 바꿔 그것만 돌려준다", async () => {
    const { loginOwner } = await import("./key-admin");
    fetchMock
      .mockResolvedValueOnce(reply(200, { success: 1, data: { token: "login-token" } }))
      .mockResolvedValueOnce(reply(201, { token: "owner-session", expires_at: "2026-12-15T03:00:00.000Z" }));

    await expect(loginOwner("a@b.c", "pw")).resolves.toEqual({
      token: "owner-session",
      expiresAt: new Date("2026-12-15T03:00:00.000Z"),
    });
    const [loginUrl, loginInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(loginUrl).toBe("https://core.test/service/auth/login");
    expect(loginInit.body).toBe(JSON.stringify({ email: "a@b.c", password: "pw" }));
    const [sessionUrl, sessionInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(sessionUrl).toBe("https://core.test/service/agent-auth/owner-session");
    expect(sessionInit.headers).toMatchObject({ "x-access-token": "login-token" });
  });

  it("틀린 아이디·비밀번호(HTTP 500 + error_code msg)는 서버 장애가 아니라 로그인 거절이다", async () => {
    const { loginOwner } = await import("./key-admin");
    fetchMock.mockResolvedValueOnce(reply(500, { success: 0, error: "아이디 또는 비밀번호를 확인해주세요.", error_code: "msg" }));

    await expect(loginOwner("a@b.c", "wrong")).rejects.toMatchObject({
      status: 401, code: "OWNER_LOGIN_FAILED", message: "아이디 또는 비밀번호를 확인해주세요.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("진짜 서버 장애는 로그인 거절로 바꾸지 않는다", async () => {
    const { loginOwner } = await import("./key-admin");
    fetchMock.mockResolvedValueOnce(new Response("<html>502</html>", { status: 502 }));
    await expect(loginOwner("a@b.c", "pw")).rejects.toMatchObject({ status: 502 });

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(loginOwner("a@b.c", "pw")).rejects.toMatchObject({ status: 502, code: "UPSTREAM_UNAVAILABLE" });
  });

  it("선생님 계정은 원장 세션으로 바꿀 수 없어 거절된다", async () => {
    const { loginOwner } = await import("./key-admin");
    fetchMock
      .mockResolvedValueOnce(reply(200, { success: 1, data: { token: "teacher-login" } }))
      .mockResolvedValueOnce(reply(403, { success: 0, error: "Owner required.", error_code: "OWNER_REQUIRED" }));

    await expect(loginOwner("t@b.c", "pw")).rejects.toMatchObject({ status: 403, code: "ACTIVE_OWNER_REQUIRED" });
  });
});

describe("키 관리", () => {
  it("허용 IP만 바꿀 때 권한은 보내지 않는다(둘 다 통째로 바꾸기라서)", async () => {
    const { updateKey } = await import("./key-admin");
    fetchMock.mockResolvedValueOnce(reply(200, { success: 1, data: {} }));

    await updateKey("owner-session", { allowedIps: ["203.0.113.10"] });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://core.test/service/open-api-key");
    expect(init.method).toBe("PATCH");
    expect(init.headers).toMatchObject({ "x-access-token": "owner-session" });
    expect(JSON.parse(String(init.body))).toEqual({ allowed_ips: ["203.0.113.10"], acknowledged_scopes: [] });
  });

  it("거절 사유(error_code)와 상태 코드를 그대로 담아 던진다", async () => {
    const { getKeyInfo, issueKey } = await import("./key-admin");
    fetchMock.mockResolvedValueOnce(reply(401, { success: 0, error: "Owner session is invalid or expired.", error_code: "OWNER_SESSION_INVALID" }));
    await expect(getKeyInfo("expired")).rejects.toMatchObject({ status: 401, code: "OWNER_SESSION_INVALID" });

    fetchMock.mockResolvedValueOnce(reply(409, { success: 0, error: "이미 키가 있습니다.", error_code: "KEY_ALREADY_EXISTS" }));
    await expect(issueKey("t", { scopes: ["students:read"], allowedIps: ["203.0.113.10"] }))
      .rejects.toMatchObject({ status: 409, code: "KEY_ALREADY_EXISTS" });
  });
});
