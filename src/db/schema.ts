import { integer, index, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

// 원장이 직접 실행한 공식 조회 결과의 표시용 스냅샷.
// request_id 컬럼에는 실행 추적용 UUID(executionId)가 들어간다.
// 진실의 원천은 항상 모두출첵 Core이며, 이 테이블은 마지막 동기화 화면 캐시일 뿐이다.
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

// 학생 게시물 응답 우편함의 로컬 사본.
// 진실의 원천은 Agent API의 응답 우편함(student_response)이며, 이 테이블은 회수(sync)로
// 가져온 사본이다. body_json은 학생 페이지가 보낸 그대로 저장하고 여기서는 해석·채점하지
// 않는다. 해석은 소비하는 기능이 자기 Zod 스키마로 검증한 뒤에만 한다 (publication-inbox.ts).
// owner_account는 로그인 계정이며 한 PC를 여러 원장이 쓰더라도 서로의 캐시·사본을 보지 못하게 하는 범위 키다.
export const publicationResponses = sqliteTable("publication_responses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerAccount: text("owner_account").notNull(),
  publicationId: text("publication_id").notNull(),
  responseId: integer("response_id").notNull(),
  bodyJson: text("body_json").notNull(),
  submittedAt: text("submitted_at").notNull(),
  collectedAt: integer("collected_at", { mode: "timestamp_ms" }).notNull(),
}, (table) => [
  // 같은 응답을 두 번 회수해도 사본이 중복되지 않게 막는다.
  uniqueIndex("publication_responses_pub_response_ux").on(table.publicationId, table.responseId),
  index("publication_responses_owner_idx").on(table.ownerAccount, table.publicationId),
]);
