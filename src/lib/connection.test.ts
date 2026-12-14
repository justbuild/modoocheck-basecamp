import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenApiKeyInfo } from "./key-admin";

/**
 * 모두출첵 연결 흐름(연결 → 인터넷 주소 변경 → 버튼 한 번으로 다시 허용 → 권한 추가)을
 * 키 관리·Open API mock으로 검증한다. 실제 네트워크는 사용하지 않고, 키 저장은 실제 SQLite를 쓴다.
 */
const dbFile = "connection-test.db";

const keyAdmin = {
  getKeyInfo: vi.fn(),
  issueKey: vi.fn(),
  renewKey: vi.fn(),
  updateKey: vi.fn(),
};
const callOpenApi = vi.fn();
const fetchMock = vi.fn();

vi.mock("./key-admin", async (importOriginal) => ({
  ...await importOriginal<typeof import("./key-admin")>(),
  getKeyInfo: (...args: unknown[]) => keyAdmin.getKeyInfo(...args),
  issueKey: (...args: unknown[]) => keyAdmin.issueKey(...args),
  renewKey: (...args: unknown[]) => keyAdmin.renewKey(...args),
  updateKey: (...args: unknown[]) => keyAdmin.updateKey(...args),
}));
vi.mock("./open-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("./open-api")>(),
  callOpenApi: (...args: unknown[]) => callOpenApi(...args),
}));
// 화면이 요구하는 권한에 "경고가 필요한 권한"(tuitions:write)이 섞인 경우까지 본다.
vi.mock("./official-catalog", async (importOriginal) => ({
  ...await importOriginal<typeof import("./official-catalog")>(),
  REQUIRED_SCOPES: ["students:read", "tuitions:write", "users:read"],
}));
vi.mock("./session", () => ({ audit: vi.fn() }));

const CONSENT = ["teachers:write", "devices:write", "tuitions:write", "messages:send"];
const HOME_IP = "203.0.113.10";
const NEW_IP = "203.0.113.77";
const OTHER_PROGRAM_IP = "198.51.100.5/32";

function session(account: string) {
  return { id: "s", account, ownerToken: `owner-token-${account}`, expiresAt: new Date(Date.now() + 60_000) };
}

function keyInfo(key: Partial<NonNullable<OpenApiKeyInfo["key"]>> | null): OpenApiKeyInfo {
  return {
    key: key && { key_id: "k-1", key_prefix: "mck_live_AAAA", scopes: [], allowed_ips: [], ...key },
    grantable_scopes: [],
    consent_required_scopes: CONSENT,
  };
}

async function ipRejected(clientIp: string) {
  const { OpenApiError } = await import("./open-api");
  return new OpenApiError("허용되지 않은 IP", 403, "IP_NOT_ALLOWED", { client_ip: clientIp }, "req-1");
}

/** 키가 없는 계정을 HOME_IP에서 연결해 둔다. 이후 테스트의 출발점이다. */
async function connectFresh(account: string) {
  const { connect } = await import("./connection");
  fetchMock.mockResolvedValueOnce(new Response(`${HOME_IP}\n`, { status: 200 }));
  keyAdmin.getKeyInfo.mockResolvedValueOnce(keyInfo(null));
  keyAdmin.issueKey.mockResolvedValueOnce({ api_key: `secret-${account}`, key_prefix: "mck_live_AAAA" });
  callOpenApi.mockResolvedValue({ data: { id: "u" } });
  keyAdmin.getKeyInfo.mockResolvedValue(keyInfo({
    scopes: ["students:read", "users:read", "tuitions:write"],
    allowed_ips: [`${HOME_IP}/32`],
  }));
  return connect(session(account), { renew: false });
}

beforeAll(() => {
  process.env.DATABASE_FILENAME = dbFile;
  process.env.BASECAMP_SESSION_KEY = Buffer.alloc(32, 7).toString("base64url");
  vi.stubGlobal("fetch", fetchMock);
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

beforeEach(() => {
  for (const mock of [...Object.values(keyAdmin), callOpenApi, fetchMock]) mock.mockReset();
});

describe("nextAllowedIps", () => {
  it("이 컴퓨터의 옛 주소만 새 주소로 바꾸고 다른 프로그램의 주소는 그대로 둔다", async () => {
    const { nextAllowedIps } = await import("./connection");
    expect(nextAllowedIps([`${HOME_IP}/32`, OTHER_PROGRAM_IP], HOME_IP, NEW_IP)).toEqual([OTHER_PROGRAM_IP, NEW_IP]);
  });

  it("전에 등록한 주소가 없으면 기존 목록에 더하기만 하고, 같은 주소를 두 번 넣지 않는다", async () => {
    const { nextAllowedIps } = await import("./connection");
    expect(nextAllowedIps([OTHER_PROGRAM_IP], null, NEW_IP)).toEqual([OTHER_PROGRAM_IP, NEW_IP]);
    expect(nextAllowedIps([`${NEW_IP}/32`], null, NEW_IP)).toEqual([NEW_IP]);
  });

  it("허용 주소가 10개를 넘게 되면 지울 주소를 고르지 않고 거절한다", async () => {
    const { nextAllowedIps } = await import("./connection");
    const full = Array.from({ length: 10 }, (_, index) => `198.51.100.${index + 1}/32`);
    expect(() => nextAllowedIps(full, null, NEW_IP)).toThrow(expect.objectContaining({ code: "ALLOWED_IP_FULL" }));
    // 그중 하나가 이 컴퓨터의 옛 주소였다면 자리가 나므로 통과한다.
    expect(nextAllowedIps(full, "198.51.100.1", NEW_IP)).toHaveLength(10);
  });
});

describe("connect", () => {
  it("키가 없으면 이 컴퓨터 주소로 새 키를 발급하고 암호화해 저장한다", async () => {
    const { requireApiKey } = await import("./connection");
    const status = await connectFresh("fresh");

    // 경고가 필요한 권한(tuitions:write)은 발급 때 켜지 않는다.
    expect(keyAdmin.issueKey).toHaveBeenCalledWith("owner-token-fresh", {
      scopes: ["students:read", "users:read"],
      allowedIps: [HOME_IP],
    });
    expect(status).toMatchObject({ state: "connected", key: { keyPrefix: "mck_live_AAAA", registeredIp: HOME_IP } });
    expect(requireApiKey("fresh")).toBe("secret-fresh");

    // 키 원문은 DB에 평문으로 남지 않는다.
    const sqlite = new Database(path.join(process.cwd(), "data", dbFile), { readonly: true });
    const row = sqlite.prepare("SELECT * FROM api_connections WHERE owner_account = ?").get("fresh");
    sqlite.close();
    expect(JSON.stringify(row)).not.toContain("secret-fresh");
  });

  it("연결 전에는 공식 데이터용 키가 없다", async () => {
    const { requireApiKey } = await import("./connection");
    expect(() => requireApiKey("nobody")).toThrow(expect.objectContaining({ code: "NOT_CONNECTED" }));
  });

  it("다른 계정의 키는 쓰지 못한다", async () => {
    const { requireApiKey } = await import("./connection");
    await connectFresh("owner-a");
    expect(() => requireApiKey("owner-b")).toThrow(expect.objectContaining({ code: "NOT_CONNECTED" }));
  });

  it("이미 키가 있으면 원장 확인 없이는 갱신하지 않는다", async () => {
    const { connect, connectionStatus } = await import("./connection");
    const owner = session("has-key");
    keyAdmin.getKeyInfo.mockResolvedValue(keyInfo({ scopes: ["students:read", "users:read"], allowed_ips: [OTHER_PROGRAM_IP] }));

    await expect(connectionStatus(owner)).resolves.toEqual({ state: "needs_connect", hasExistingKey: true });
    await expect(connect(owner, { renew: false })).rejects.toMatchObject({ code: "RENEW_CONFIRM_REQUIRED" });
    expect(keyAdmin.renewKey).not.toHaveBeenCalled();
    expect(keyAdmin.issueKey).not.toHaveBeenCalled();
  });

  it("확인하면 새 키로 갱신하고, 이 컴퓨터 주소가 막혀 있으면 이어서 허용한다", async () => {
    const { connect, requireApiKey } = await import("./connection");
    const owner = session("renewing");
    const before = keyInfo({ scopes: ["students:read", "users:read", "tuitions:write"], allowed_ips: [OTHER_PROGRAM_IP] });
    const after = keyInfo({ ...before.key!, key_prefix: "mck_live_BBBB", allowed_ips: [OTHER_PROGRAM_IP, `${NEW_IP}/32`] });
    keyAdmin.getKeyInfo
      .mockResolvedValueOnce(before)                                         // connect: 지금 키 확인
      .mockResolvedValueOnce({ ...before, key: { ...before.key!, key_prefix: "mck_live_BBBB" } }) // allowCurrentIp
      .mockResolvedValue(after);                                             // 마지막 상태 확인
    keyAdmin.renewKey.mockResolvedValueOnce({ api_key: "secret-renewed", key_prefix: "mck_live_BBBB" });
    callOpenApi.mockRejectedValueOnce(await ipRejected(NEW_IP)).mockResolvedValue({ data: { id: "u" } });

    const status = await connect(owner, { renew: true });
    expect(keyAdmin.renewKey).toHaveBeenCalledWith("owner-token-renewing");
    expect(keyAdmin.updateKey).toHaveBeenCalledWith("owner-token-renewing", { allowedIps: [OTHER_PROGRAM_IP, NEW_IP] });
    expect(status).toMatchObject({ state: "connected", key: { keyPrefix: "mck_live_BBBB", registeredIp: NEW_IP } });
    expect(requireApiKey("renewing")).toBe("secret-renewed");
  });
});

describe("인터넷 주소가 바뀌었을 때", () => {
  it("상태가 ip_blocked가 되고 모두출첵이 본 새 주소를 알려 준다", async () => {
    const { connectionStatus } = await import("./connection");
    await connectFresh("moved");
    callOpenApi.mockReset().mockRejectedValue(await ipRejected(NEW_IP));

    await expect(connectionStatus(session("moved"))).resolves.toEqual({ state: "ip_blocked", clientIp: NEW_IP });
  });

  it("허용하기 한 번으로 옛 주소를 새 주소로 바꿔 등록하고 다시 연결된다", async () => {
    const { allowCurrentIp, connectionStatus } = await import("./connection");
    const owner = session("moved-fix");
    await connectFresh("moved-fix");

    const scopes = ["students:read", "users:read", "tuitions:write"];
    keyAdmin.getKeyInfo.mockReset()
      .mockResolvedValueOnce(keyInfo({ scopes, allowed_ips: [`${HOME_IP}/32`, OTHER_PROGRAM_IP] }))
      .mockResolvedValue(keyInfo({ scopes, allowed_ips: [OTHER_PROGRAM_IP, `${NEW_IP}/32`] }));
    callOpenApi.mockReset().mockRejectedValueOnce(await ipRejected(NEW_IP)).mockResolvedValue({ data: { id: "u" } });

    const status = await allowCurrentIp(owner);
    // 등록하는 주소는 모두출첵이 거절 응답에 적어 준 주소다. 다른 프로그램의 주소는 남긴다.
    expect(keyAdmin.updateKey).toHaveBeenCalledTimes(1);
    expect(keyAdmin.updateKey).toHaveBeenCalledWith("owner-token-moved-fix", { allowedIps: [OTHER_PROGRAM_IP, NEW_IP] });
    expect(status).toMatchObject({ state: "connected", key: { registeredIp: NEW_IP } });
    await expect(connectionStatus(owner)).resolves.toMatchObject({ state: "connected" });
  });

  it("막혀 있지 않으면 허용 목록을 건드리지 않는다", async () => {
    const { allowCurrentIp } = await import("./connection");
    await connectFresh("not-blocked");
    keyAdmin.updateKey.mockClear();

    await expect(allowCurrentIp(session("not-blocked"))).resolves.toMatchObject({ state: "connected" });
    expect(keyAdmin.updateKey).not.toHaveBeenCalled();
  });

  it("거절 응답에 주소가 없으면 아무 주소도 등록하지 않는다", async () => {
    const { allowCurrentIp } = await import("./connection");
    const { OpenApiError } = await import("./open-api");
    await connectFresh("no-ip");
    keyAdmin.updateKey.mockClear();
    callOpenApi.mockReset().mockRejectedValue(new OpenApiError("거절", 403, "IP_NOT_ALLOWED", {}));

    await expect(allowCurrentIp(session("no-ip"))).rejects.toMatchObject({ code: "CLIENT_IP_UNKNOWN" });
    expect(keyAdmin.updateKey).not.toHaveBeenCalled();
  });
});

describe("connectionStatus", () => {
  it("다른 곳에서 키를 갱신·폐기했으면 다시 연결이 필요하다", async () => {
    const { connectionStatus } = await import("./connection");
    await connectFresh("rotated");

    keyAdmin.getKeyInfo.mockReset().mockResolvedValue(keyInfo({ key_prefix: "mck_live_ZZZZ" }));
    await expect(connectionStatus(session("rotated"))).resolves.toEqual({ state: "needs_connect", hasExistingKey: true });

    keyAdmin.getKeyInfo.mockReset().mockResolvedValue(keyInfo(null));
    await expect(connectionStatus(session("rotated"))).resolves.toEqual({ state: "needs_connect", hasExistingKey: false });
  });

  it("구독 종료나 키 정지는 버튼으로 풀 수 없는 차단으로 알린다", async () => {
    const { connectionStatus } = await import("./connection");
    const { OpenApiError } = await import("./open-api");
    await connectFresh("suspended");
    callOpenApi.mockReset().mockRejectedValue(new OpenApiError("suspended", 403, "KEY_SUSPENDED"));

    await expect(connectionStatus(session("suspended"))).resolves.toMatchObject({ state: "blocked", code: "KEY_SUSPENDED" });
  });

  it("모두출첵 서버 장애는 연결 문제와 구분한다", async () => {
    const { connectionStatus } = await import("./connection");
    const { OpenApiError } = await import("./open-api");
    await connectFresh("outage");
    callOpenApi.mockReset().mockRejectedValue(new OpenApiError("down", 502, "UPSTREAM_UNAVAILABLE"));

    await expect(connectionStatus(session("outage"))).resolves.toMatchObject({ state: "unreachable" });
  });

  it("원장 로그인 세션이 끝났으면 그대로 던져 다시 로그인하게 한다", async () => {
    const { connectionStatus } = await import("./connection");
    const { KeyAdminError } = await import("./key-admin");
    keyAdmin.getKeyInfo.mockRejectedValue(new KeyAdminError("만료", 401, "OWNER_SESSION_INVALID"));

    await expect(connectionStatus(session("expired"))).rejects.toMatchObject({ status: 401 });
  });
});

describe("권한 추가", () => {
  it("키에 없는 권한을 알려 주고, 경고가 필요한 권한을 따로 표시한다", async () => {
    const { connectionStatus } = await import("./connection");
    await connectFresh("scopes");
    keyAdmin.getKeyInfo.mockReset().mockResolvedValue(keyInfo({ scopes: ["students:read"], allowed_ips: [`${HOME_IP}/32`] }));

    await expect(connectionStatus(session("scopes"))).resolves.toEqual({
      state: "scope_missing",
      missing: ["tuitions:write", "users:read"],
      consent: ["tuitions:write"],
    });
  });

  it("경고를 확인하지 않은 권한은 켜지 않는다", async () => {
    const { grantMissingScopes } = await import("./connection");
    await connectFresh("consent");
    keyAdmin.getKeyInfo.mockReset().mockResolvedValue(keyInfo({ scopes: ["students:read"], allowed_ips: [`${HOME_IP}/32`] }));
    keyAdmin.updateKey.mockClear();

    await expect(grantMissingScopes(session("consent"), [])).rejects.toMatchObject({ code: "SCOPE_CONSENT_REQUIRED" });
    expect(keyAdmin.updateKey).not.toHaveBeenCalled();
  });

  it("확인한 뒤에는 기존 권한에 더해 한 번에 켜고, 확인한 권한을 함께 보낸다", async () => {
    const { grantMissingScopes } = await import("./connection");
    await connectFresh("granted");
    keyAdmin.getKeyInfo.mockReset().mockResolvedValue(keyInfo({ scopes: ["students:read", "notices:read"], allowed_ips: [`${HOME_IP}/32`] }));
    keyAdmin.updateKey.mockClear();

    await grantMissingScopes(session("granted"), ["tuitions:write"]);
    // scopes는 "더하기"가 아니라 통째로 바꾸기라서, 화면이 쓰지 않는 기존 권한(notices:read)도 지키려면 함께 보내야 한다.
    expect(keyAdmin.updateKey).toHaveBeenCalledWith("owner-token-granted", {
      scopes: ["students:read", "notices:read", "tuitions:write", "users:read"],
      acknowledgedScopes: ["tuitions:write"],
    });
  });
});
