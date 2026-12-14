import "server-only";

import { isIP } from "node:net";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { apiConnections } from "@/db/schema";
import type { ConnectionStatus } from "./connection-shared";
import { openString, sealString } from "./crypto";
import { runtimeConfig } from "./env";
import { getKeyInfo, issueKey, KeyAdminError, renewKey, updateKey, type OpenApiKeyInfo } from "./key-admin";
import { REQUIRED_SCOPES } from "./official-catalog";
import { callOpenApi, OpenApiError } from "./open-api";
import { describeOpenApiError } from "./open-api-messages";
import { audit, type OwnerSession } from "./session";

/**
 * 모두출첵 연결(Open API 키) 관리.
 *
 * - 공식 데이터 호출은 이 컴퓨터에 암호화해 둔 API 키로 한다 (requireApiKey).
 * - 키 발급·허용 IP·권한 변경은 원장 로그인 세션으로 키 관리 주소를 부른다 (key-admin.ts).
 * - 허용 IP에 넣는 주소는 브라우저가 보낸 값이 아니라, 모두출첵이 거절 응답에 적어 준
 *   "이 서버의 접속 주소"다. 화면에서 임의의 주소를 허용 목록에 넣을 수 없다.
 */
export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly resolution: string,
  ) {
    super(message);
    this.name = "ConnectionError";
  }
}

/** 키 하나에 넣을 수 있는 허용 IP 개수(모두출첵 제한). */
const MAX_ALLOWED_IPS = 10;

type StoredKey = { apiKey: string; keyPrefix: string; registeredIp: string | null };

function readStoredKey(account: string): StoredKey | null {
  const row = getDb().select().from(apiConnections).where(eq(apiConnections.ownerAccount, account)).get();
  if (!row) return null;
  return {
    keyPrefix: row.keyPrefix,
    registeredIp: row.registeredIp,
    apiKey: openString({ ciphertext: row.keyCiphertext, iv: row.keyIv, tag: row.keyTag }, runtimeConfig().sessionKey),
  };
}

function saveStoredKey(account: string, apiKey: string, keyPrefix: string, registeredIp: string | null) {
  const sealed = sealString(apiKey, runtimeConfig().sessionKey);
  const now = new Date();
  const values = {
    keyPrefix,
    keyCiphertext: sealed.ciphertext,
    keyIv: sealed.iv,
    keyTag: sealed.tag,
    registeredIp,
    updatedAt: now,
  };
  getDb().insert(apiConnections).values({ ownerAccount: account, createdAt: now, ...values })
    .onConflictDoUpdate({ target: apiConnections.ownerAccount, set: values }).run();
}

/** 공식 데이터 호출에 쓸 API 키. 연결 전이면 NOT_CONNECTED를 던진다. */
export function requireApiKey(account: string): string {
  const stored = readStoredKey(account);
  if (!stored) {
    throw new ConnectionError(
      "아직 모두출첵과 연결되지 않았습니다.",
      409,
      "NOT_CONNECTED",
      "화면에 뜨는 안내 창에서 ‘연결하기’를 눌러 주세요.",
    );
  }
  return stored.apiKey;
}

/** 키에 없는 필요 권한. */
export function missingScopes(granted: string[], required: string[] = REQUIRED_SCOPES): string[] {
  return required.filter((scope) => !granted.includes(scope));
}

/**
 * 새 허용 IP 목록을 만든다. Basecamp가 전에 등록한 이 컴퓨터의 옛 주소(previous)는 빼고
 * 새 주소(ip)를 넣는다. 다른 프로그램이 넣어 둔 주소는 그대로 둔다.
 */
export function nextAllowedIps(existing: string[], previous: string | null, ip: string): string[] {
  const host = (entry: string) => entry.split("/")[0];
  const kept = existing.filter((entry) => host(entry) !== previous && host(entry) !== ip);
  const next = [...kept, ip];
  if (next.length > MAX_ALLOWED_IPS) {
    throw new ConnectionError(
      `허용 주소가 이미 ${MAX_ALLOWED_IPS}개라 더 넣을 수 없습니다.`,
      409,
      "ALLOWED_IP_FULL",
      "모두출첵 Open API 키 관리 화면(open-api.modoocheck.com/keys)에서 쓰지 않는 허용 IP를 지운 뒤 다시 눌러 주세요.",
    );
  }
  return next;
}

/** 키로 가벼운 조회를 한 번 해서 지금 쓸 수 있는 상태인지 본다. 쓸 수 있으면 null. */
async function probe(apiKey: string): Promise<OpenApiError | null> {
  try {
    await callOpenApi(apiKey, { method: "GET", path: "/account" });
    return null;
  } catch (error) {
    if (error instanceof OpenApiError) return error;
    throw error;
  }
}

/** 키 관리 주소 조회. 원장 세션 만료(401)는 그대로 던져 다시 로그인하게 하고, 그 밖의 실패는 상태로 돌려준다. */
async function loadKeyInfo(ownerToken: string): Promise<OpenApiKeyInfo | ConnectionStatus> {
  try {
    return await getKeyInfo(ownerToken);
  } catch (error) {
    if (!(error instanceof KeyAdminError) || error.status === 401) throw error;
    return error.status >= 500
      ? { state: "unreachable", message: error.message }
      : { state: "blocked", code: error.code, message: error.message };
  }
}

function isStatus(value: OpenApiKeyInfo | ConnectionStatus): value is ConnectionStatus {
  return "state" in value;
}

/** 지금 연결 상태. 화면은 이 값 하나로 무엇을 안내할지 정한다. */
export async function connectionStatus(session: OwnerSession): Promise<ConnectionStatus> {
  const stored = readStoredKey(session.account);
  const [info, problem] = await Promise.all([
    loadKeyInfo(session.ownerToken),
    stored ? probe(stored.apiKey) : Promise.resolve(null),
  ]);
  if (isStatus(info)) return info;
  if (!stored || !info.key || info.key.key_prefix !== stored.keyPrefix) {
    return { state: "needs_connect", hasExistingKey: info.key !== null };
  }

  if (problem && problem.code !== "SCOPE_NOT_GRANTED") {
    if (problem.code === "IP_NOT_ALLOWED") {
      return { state: "ip_blocked", clientIp: String(problem.details.client_ip ?? "") };
    }
    if (problem.code === "API_KEY_INVALID" || problem.code === "API_KEY_REQUIRED") {
      return { state: "needs_connect", hasExistingKey: true };
    }
    const guide = describeOpenApiError(problem);
    if (problem.status >= 500 || problem.code === "RATE_LIMITED") {
      return { state: "unreachable", message: guide.cause };
    }
    return { state: "blocked", code: problem.code, message: `${guide.cause} ${guide.resolution}` };
  }

  const missing = missingScopes(info.key.scopes);
  if (missing.length > 0) {
    return {
      state: "scope_missing",
      missing,
      consent: missing.filter((scope) => info.consent_required_scopes.includes(scope)),
    };
  }
  return {
    state: "connected",
    key: {
      keyPrefix: info.key.key_prefix,
      scopes: info.key.scopes,
      allowedIps: info.key.allowed_ips,
      registeredIp: stored.registeredIp,
    },
  };
}

/** 키 발급에 넣을 이 컴퓨터의 공인 IP(인터넷에서 보이는 주소)를 알아낸다. */
async function detectPublicIp(): Promise<string> {
  try {
    const response = await fetch("https://checkip.amazonaws.com", {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const ip = (await response.text()).trim();
    if (response.ok && isIP(ip)) return ip;
  } catch {
    // 아래에서 같은 안내로 처리한다.
  }
  throw new ConnectionError(
    "이 컴퓨터의 인터넷 주소를 확인하지 못했습니다.",
    502,
    "PUBLIC_IP_UNKNOWN",
    "인터넷 연결을 확인한 뒤 다시 눌러 주세요.",
  );
}

/**
 * 모두출첵이 이 컴퓨터를 허용 IP가 아니라고 거절하고 있으면, 거절 응답에 적힌 주소를
 * 허용 IP에 등록한다(전에 등록한 이 컴퓨터의 옛 주소는 뺀다). 거절 상태가 아니면 아무것도 바꾸지 않는다.
 */
export async function allowCurrentIp(session: OwnerSession): Promise<ConnectionStatus> {
  const stored = readStoredKey(session.account);
  if (!stored) return connectionStatus(session);
  const problem = await probe(stored.apiKey);
  if (problem?.code !== "IP_NOT_ALLOWED") return connectionStatus(session);

  const ip = String(problem.details.client_ip ?? "");
  if (!isIP(ip)) {
    throw new ConnectionError(
      "모두출첵이 이 컴퓨터의 인터넷 주소를 알려 주지 않았습니다.",
      502,
      "CLIENT_IP_UNKNOWN",
      "잠시 뒤 다시 눌러 주세요. 계속되면 모두출첵 고객센터(1522-5532)에 문의해 주세요.",
    );
  }
  const info = await getKeyInfo(session.ownerToken);
  if (!info.key) return connectionStatus(session);
  await updateKey(session.ownerToken, {
    allowedIps: nextAllowedIps(info.key.allowed_ips, stored.registeredIp, ip),
  });
  saveStoredKey(session.account, stored.apiKey, stored.keyPrefix, ip);
  audit("ALLOWED_IP_REGISTERED", session.account, null, { ip, replaced: stored.registeredIp });
  return connectionStatus(session);
}

/**
 * 이 컴퓨터를 모두출첵과 연결한다. 키가 없으면 새로 발급하고, 이미 있으면 새 키로 갱신한다.
 * 키 원문은 다시 조회할 수 없어서, 이미 있는 키를 이 컴퓨터가 쓰려면 갱신밖에 없다.
 * 갱신하면 그 키를 쓰던 다른 프로그램이 멈추므로 원장이 확인했을 때(renew)만 한다.
 */
export async function connect(session: OwnerSession, options: { renew: boolean }): Promise<ConnectionStatus> {
  const info = await getKeyInfo(session.ownerToken);
  // 경고 확인이 필요한 권한은 여기서 켜지 않는다. 연결 뒤 "권한 추가하기"에서 경고를 보여 주고 켠다.
  const grantable = (scopes: string[]) => scopes.filter((scope) => !info.consent_required_scopes.includes(scope));

  if (!info.key) {
    const ip = await detectPublicIp();
    const issued = await issueKey(session.ownerToken, { scopes: grantable(REQUIRED_SCOPES), allowedIps: [ip] });
    saveStoredKey(session.account, issued.api_key, issued.key_prefix, ip);
    audit("OPEN_API_CONNECTED", session.account, null, { key_prefix: issued.key_prefix, renewed: false });
  } else {
    if (!options.renew) {
      throw new ConnectionError(
        "이 계정에는 이미 발급된 모두출첵 연결 키가 있습니다.",
        409,
        "RENEW_CONFIRM_REQUIRED",
        "새 키로 바꾸면 기존 키를 쓰던 다른 프로그램은 멈춥니다. 확인한 뒤 다시 눌러 주세요.",
      );
    }
    const renewed = await renewKey(session.ownerToken);
    const previous = readStoredKey(session.account);
    saveStoredKey(session.account, renewed.api_key, renewed.key_prefix, previous?.registeredIp ?? null);
    const added = grantable(missingScopes(info.key.scopes));
    if (added.length > 0) await updateKey(session.ownerToken, { scopes: [...info.key.scopes, ...added] });
    audit("OPEN_API_CONNECTED", session.account, null, { key_prefix: renewed.key_prefix, renewed: true });
  }
  // 방금 원장이 "이 컴퓨터를 연결"했으므로, 이 컴퓨터 주소가 허용 목록에 없으면 바로 등록한다.
  return allowCurrentIp(session);
}

/**
 * 화면에 필요한데 키에 없는 권한을 켠다. 경고가 필요한 권한은 원장이 화면에서 경고를
 * 확인한 것(acknowledged)만 켤 수 있다.
 */
export async function grantMissingScopes(session: OwnerSession, acknowledged: string[]): Promise<ConnectionStatus> {
  const info = await getKeyInfo(session.ownerToken);
  if (!info.key) return connectionStatus(session);
  const missing = missingScopes(info.key.scopes);
  if (missing.length === 0) return connectionStatus(session);
  const consent = missing.filter((scope) => info.consent_required_scopes.includes(scope));
  if (consent.some((scope) => !acknowledged.includes(scope))) {
    throw new ConnectionError(
      "경고를 확인해야 켤 수 있는 권한이 있습니다.",
      400,
      "SCOPE_CONSENT_REQUIRED",
      "안내 창의 경고를 읽고 확인란에 표시한 뒤 다시 눌러 주세요.",
    );
  }
  await updateKey(session.ownerToken, { scopes: [...info.key.scopes, ...missing], acknowledgedScopes: consent });
  audit("OPEN_API_SCOPES_GRANTED", session.account, null, { scopes: missing });
  return connectionStatus(session);
}
