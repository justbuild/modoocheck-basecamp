import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  account: text("account").notNull(),
  ownerTokenCiphertext: text("owner_token_ciphertext").notNull(),
  ownerTokenIv: text("owner_token_iv").notNull(),
  ownerTokenTag: text("owner_token_tag").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// 공식 조회(Open API) 결과의 표시용 스냅샷.
// request_id 컬럼에는 실행 추적용 UUID(executionId)가 들어간다.
// 진실의 원천은 항상 모두출첵이며, 이 테이블은 마지막 동기화 화면 캐시일 뿐이다.
// owner_account는 로그인 계정이며 한 PC를 여러 원장이 쓰더라도 서로의 캐시·사본을 보지 못하게 하는 범위 키다.
export const officialSnapshots = sqliteTable("official_snapshots", {
  ownerAccount: text("owner_account").notNull(),
  key: text("key").notNull(),
  requestId: text("request_id").notNull(),
  dataJson: text("data_json").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerAccount, table.key] }),
]);

export const localAudit = sqliteTable("local_audit", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  eventType: text("event_type").notNull(),
  actorAccount: text("actor_account"),
  requestId: text("request_id"),
  evidenceJson: text("evidence_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// 이 컴퓨터가 쓰는 모두출첵 Open API 키. 키 원문은 AES-256-GCM 암호문으로만 저장한다.
// registered_ip는 Basecamp가 "이 컴퓨터의 인터넷 주소"로 허용 IP에 등록해 둔 값이다.
// 주소가 바뀌면 이 값만 새 주소로 바꿔 끼워, 다른 프로그램이 넣은 허용 IP는 건드리지 않는다.
// owner_account는 로그인 계정이며 한 PC를 여러 원장이 쓰더라도 서로의 키를 쓰지 못하게 하는 범위 키다.
export const apiConnections = sqliteTable("api_connections", {
  ownerAccount: text("owner_account").primaryKey(),
  keyPrefix: text("key_prefix").notNull(),
  keyCiphertext: text("key_ciphertext").notNull(),
  keyIv: text("key_iv").notNull(),
  keyTag: text("key_tag").notNull(),
  registeredIp: text("registered_ip"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});
