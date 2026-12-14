import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 공식 작업 실행 흐름(연결된 API 키로 Open API 호출 → 조회 스냅샷 저장)을
 * Open API mock으로 검증한다. 실제 네트워크는 사용하지 않는다.
 */
const dbFile = "official-test.db";
const STUDENT_ID = "c88515ccf5a011efa0cc0ae448ca5109";

const callOpenApi = vi.fn();
const requireApiKey = vi.fn((account: string) => `key-of-${account}`);

vi.mock("./open-api", () => ({
  callOpenApi: (...args: unknown[]) => callOpenApi(...args),
}));
vi.mock("./connection", () => ({
  requireApiKey: (account: string) => requireApiKey(account),
}));
vi.mock("./session", () => ({
  audit: vi.fn(),
}));

const session = { id: "s", account: "owner", ownerToken: "owner-token", expiresAt: new Date(Date.now() + 60_000) };

beforeAll(() => {
  process.env.DATABASE_FILENAME = dbFile;
  const cwdData = path.join(process.cwd(), "data");
  fs.mkdirSync(cwdData, { recursive: true });
  const sqlite = new Database(path.join(cwdData, dbFile));
  migrate(drizzle(sqlite), { migrationsFolder: path.resolve("./drizzle") });
  sqlite.close();
});

afterAll(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(path.join(process.cwd(), "data", `${dbFile}${suffix}`), { force: true });
  }
});

describe("official execution", () => {
  it("조회는 이 계정의 API 키로 Open API를 부르고 스냅샷을 저장한다", async () => {
    const { runOfficialOperation, readSnapshot } = await import("./official");

    callOpenApi.mockResolvedValueOnce({ data: [{ id: "7", name: "월수금반", student_count: 3 }] });
    const view = await runOfficialOperation(session, "groups.list", {});
    expect(view).toMatchObject({ operation: "groups.list", kind: "READ", status: "EXECUTED" });
    // 원장 로그인 토큰이 아니라 연결된 API 키로 부른다.
    expect(callOpenApi).toHaveBeenCalledWith("key-of-owner", {
      method: "GET",
      path: "/groups",
      query: undefined,
      body: undefined,
    });

    const snapshot = readSnapshot("owner", "groups");
    expect(snapshot?.data).toEqual([{ id: "7", name: "월수금반", student_count: 3 }]);
  });

  it("다른 계정의 스냅샷은 읽히지 않는다", async () => {
    const { readSnapshot } = await import("./official");

    expect(readSnapshot("other-owner", "groups")).toBeNull();
  });

  it("변경은 한 번의 호출로 실행되고 스냅샷을 만들지 않는다", async () => {
    const { runOfficialOperation } = await import("./official");
    callOpenApi.mockClear();

    callOpenApi.mockResolvedValueOnce({ data: { id: STUDENT_ID, name: "홍길동" } });
    const body = { name: "홍길동", contacts: [{ name: "보호자", phone: "01012345678" }] };
    const view = await runOfficialOperation(session, "students.create", { body });
    expect(view).toMatchObject({ operation: "students.create", kind: "WRITE", status: "EXECUTED" });
    expect(view.data).toBeUndefined();
    expect(callOpenApi).toHaveBeenCalledTimes(1);
    expect(callOpenApi).toHaveBeenCalledWith("key-of-owner", { method: "POST", path: "/students", query: undefined, body });
  });

  it("스냅샷 없는 조회(학생 상세)는 응답 데이터를 그대로 돌려준다", async () => {
    const { runOfficialOperation } = await import("./official");
    callOpenApi.mockClear();

    callOpenApi.mockResolvedValueOnce({ data: { id: STUDENT_ID, name: "홍길동", memo: "메모" } });
    const view = await runOfficialOperation(session, "students.detail", { params: { student_id: STUDENT_ID } });
    expect(view).toMatchObject({ operation: "students.detail", kind: "READ", status: "EXECUTED" });
    expect(view.data).toEqual({ id: STUDENT_ID, name: "홍길동", memo: "메모" });
    expect(callOpenApi).toHaveBeenCalledWith("key-of-owner", expect.objectContaining({
      method: "GET",
      path: `/students/${STUDENT_ID}`,
    }));
  });

  it("본문이 없는 응답(204, 삭제)도 실행 완료로 처리한다", async () => {
    const { runOfficialOperation } = await import("./official");
    callOpenApi.mockClear();

    callOpenApi.mockResolvedValueOnce({ data: null });
    const view = await runOfficialOperation(session, "groups.delete", { params: { group_id: "7" } });
    expect(view.status).toBe("EXECUTED");
    expect(callOpenApi).toHaveBeenCalledWith("key-of-owner", expect.objectContaining({
      method: "DELETE",
      path: "/groups/7",
    }));
  });

  it("Open API 실패는 그대로 던지고 스냅샷을 바꾸지 않는다", async () => {
    const { runOfficialOperation, readSnapshot } = await import("./official");
    callOpenApi.mockClear();

    const before = readSnapshot("owner", "groups");
    callOpenApi.mockRejectedValueOnce(new Error("IP_NOT_ALLOWED"));
    await expect(runOfficialOperation(session, "groups.list", {})).rejects.toThrow("IP_NOT_ALLOWED");
    expect(readSnapshot("owner", "groups")?.data).toEqual(before?.data);
  });

  it("아직 연결 전이면 Open API를 부르지 않고 실패한다", async () => {
    const { runOfficialOperation } = await import("./official");
    callOpenApi.mockClear();

    requireApiKey.mockImplementationOnce(() => { throw new Error("NOT_CONNECTED"); });
    await expect(runOfficialOperation(session, "groups.list", {})).rejects.toThrow("NOT_CONNECTED");
    expect(callOpenApi).not.toHaveBeenCalled();
  });
});
