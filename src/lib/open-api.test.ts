import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/** Open API 클라이언트의 요청 조립과 응답·오류 해석을 fetch mock으로 검증한다. */
const fetchMock = vi.fn();

beforeAll(() => {
  process.env.BASECAMP_SESSION_KEY = "k".repeat(43);
  process.env.BASECAMP_OPEN_API_BASE = "https://open-api.test/v1";
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => fetchMock.mockReset());

function reply(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

describe("callOpenApi", () => {
  it("키를 Bearer로 보내고 목록 조건은 쉼표로 이어 붙인다", async () => {
    const { callOpenApi } = await import("./open-api");
    fetchMock.mockResolvedValueOnce(reply(200, { data: [{ id: "1" }], page: { number: 1, size: 20, total: 57 } }));

    const result = await callOpenApi("mck_test_key", {
      method: "GET",
      path: "/students",
      query: { ids: ["a", "b"], is_resting: false, group_id: undefined },
    });
    expect(result).toEqual({ data: [{ id: "1" }], page: { number: 1, size: 20, total: 57 } });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe("https://open-api.test/v1/students?ids=a%2Cb&is_resting=false");
    expect(init.headers).toMatchObject({ authorization: "Bearer mck_test_key" });
    expect(init.body).toBeUndefined();
  });

  it("쓰기 요청은 JSON 본문과 Idempotency-Key를 보낸다", async () => {
    const { callOpenApi } = await import("./open-api");
    fetchMock.mockResolvedValueOnce(reply(201, { data: { id: "9" } }));

    await callOpenApi("k", { method: "POST", path: "/groups", body: { name: "월수금반" }, idempotencyKey: "once-1" });
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ name: "월수금반" }));
    expect(init.headers).toMatchObject({ "content-type": "application/json", "idempotency-key": "once-1" });
  });

  it("본문 없는 성공(204)은 data null로 돌려준다", async () => {
    const { callOpenApi } = await import("./open-api");
    fetchMock.mockResolvedValueOnce(reply(204));
    await expect(callOpenApi("k", { method: "DELETE", path: "/groups/7" })).resolves.toEqual({ data: null });
  });

  it("거절 응답의 code·details·request_id를 그대로 담아 던진다", async () => {
    const { callOpenApi, OpenApiError } = await import("./open-api");
    fetchMock.mockResolvedValueOnce(reply(403, {
      error: { code: "IP_NOT_ALLOWED", message: "허용되지 않은 IP", details: { client_ip: "203.0.113.7" }, request_id: "req-1" },
    }));

    const error = await callOpenApi("k", { method: "GET", path: "/account" }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(OpenApiError);
    expect(error).toMatchObject({
      status: 403, code: "IP_NOT_ALLOWED", details: { client_ip: "203.0.113.7" }, requestId: "req-1",
    });
  });

  it("연결 실패와 해석할 수 없는 응답은 서버 장애로 구분한다", async () => {
    const { callOpenApi } = await import("./open-api");

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(callOpenApi("k", { method: "GET", path: "/account" }))
      .rejects.toMatchObject({ status: 502, code: "UPSTREAM_UNAVAILABLE" });

    fetchMock.mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(callOpenApi("k", { method: "GET", path: "/account" }))
      .rejects.toMatchObject({ status: 502, code: "UPSTREAM_MALFORMED" });

    fetchMock.mockResolvedValueOnce(reply(200, { unexpected: true }));
    await expect(callOpenApi("k", { method: "GET", path: "/account" }))
      .rejects.toMatchObject({ status: 502, code: "UPSTREAM_MALFORMED" });
  });
});
