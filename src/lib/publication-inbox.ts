import "server-only";

import { and, asc, count, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { ZodType } from "zod";
import { publicationResponses } from "@/db/schema";
import { listPublicationResponses } from "./agent-api";

/**
 * 학생 게시물 응답 우편함 회수(수거) 파이프라인.
 *
 * - Agent API의 우편함이 진실의 원천이고, 여기서는 로컬 사본(publication_responses)만 쌓는다.
 * - 회수 단계에서는 body를 절대 해석하지 않는다. 해석·검증은 소비하는 기능이
 *   자기 Zod 스키마로 `partitionResponses`를 통해서만 한다.
 * - 검증에 실패한 응답은 버리지 않고 rejected 목록으로 보존한다 (통계에서 제외하되 유실 금지).
 */

type Db = BetterSQLite3Database<Record<string, unknown>>;

/** Agent API 응답 페이지 최대 크기 (서버 계약: limit ≤ 200). */
const PAGE_LIMIT = 200;

/**
 * 서버가 submitted_at 순으로 offset 페이징을 하는데, 같은 시각(ms) 응답끼리는 순서가
 * 흔들릴 수 있다. 경계에서 응답이 빠지지 않도록 이미 가진 개수보다 이만큼 겹쳐 다시 읽고,
 * 중복은 (publication_id, response_id) 유니크 인덱스가 걸러낸다.
 */
const OVERLAP = 50;

export type SyncResult = {
  publicationId: string;
  /** Agent API 우편함이 알려준 전체 응답 수 */
  total: number;
  /** 이번 회수로 새로 저장된 응답 수 */
  added: number;
  /** 회수 후 로컬 사본에 있는 응답 수 */
  collected: number;
};

export type CollectedResponse = {
  responseId: number;
  /** 학생 페이지가 보낸 JSON 그대로. 해석 전이므로 unknown이다. */
  body: unknown;
  submittedAt: string;
  collectedAt: Date;
};

export type PartitionedResponses<T> = {
  /** 기능 스키마 검증을 통과한 응답 */
  accepted: { responseId: number; submittedAt: string; data: T }[];
  /** 검증에 실패한 응답 — 버리지 말고 별도 목록으로 원장에게 보여준다 */
  rejected: { responseId: number; submittedAt: string; body: unknown; reason: string }[];
};

function countCollected(db: Db, ownerAccount: string, publicationId: string): number {
  const row = db
    .select({ value: count() })
    .from(publicationResponses)
    .where(and(
      eq(publicationResponses.ownerAccount, ownerAccount),
      eq(publicationResponses.publicationId, publicationId),
    ))
    .get();
  return row?.value ?? 0;
}

/** 게시물별 로컬 사본 개수 집계 (목록 화면에서 회수 현황 표시용). */
export function countCollectedByPublication(db: Db, ownerAccount: string): Map<string, number> {
  const rows = db
    .select({ publicationId: publicationResponses.publicationId, value: count() })
    .from(publicationResponses)
    .where(eq(publicationResponses.ownerAccount, ownerAccount))
    .groupBy(publicationResponses.publicationId)
    .all();
  return new Map(rows.map((row) => [row.publicationId, row.value]));
}

/**
 * Agent API 우편함에서 새 응답을 회수해 로컬 사본에 추가한다.
 * 우편함은 추가 전용(append-only)이므로 로컬 개수를 offset 삼아 이어서 읽는다.
 */
export async function syncPublicationResponses(
  db: Db,
  ownerAccount: string,
  ownerToken: string,
  publicationId: string,
  fetchPage: typeof listPublicationResponses = listPublicationResponses,
): Promise<SyncResult> {
  let added = 0;
  let total = 0;
  for (;;) {
    const before = countCollected(db, ownerAccount, publicationId);
    const offset = Math.max(0, before - OVERLAP);
    const page = await fetchPage(ownerToken, publicationId, { limit: PAGE_LIMIT, offset });
    total = page.total;
    const now = new Date();
    for (const response of page.responses) {
      const result = db
        .insert(publicationResponses)
        .values({
          ownerAccount,
          publicationId,
          responseId: response.response_id,
          bodyJson: JSON.stringify(response.body ?? null),
          submittedAt: response.submitted_at,
          collectedAt: now,
        })
        .onConflictDoNothing()
        .run();
      added += result.changes;
    }
    const after = countCollected(db, ownerAccount, publicationId);
    // 우편함 끝까지 읽었으면 종료.
    if (offset + page.responses.length >= total) break;
    // 페이지가 비었거나 전부 이미 가진 응답이면 더 읽어도 진전이 없으므로 종료 (무한 반복 방지).
    if (page.responses.length === 0 || after === before) break;
  }
  return { publicationId, total, added, collected: countCollected(db, ownerAccount, publicationId) };
}

/** 회수해 둔 로컬 사본을 제출 시각 순으로 읽는다. body는 해석하지 않은 원본 JSON이다. */
export function readCollectedResponses(db: Db, ownerAccount: string, publicationId: string): CollectedResponse[] {
  return db
    .select()
    .from(publicationResponses)
    .where(and(
      eq(publicationResponses.ownerAccount, ownerAccount),
      eq(publicationResponses.publicationId, publicationId),
    ))
    .orderBy(asc(publicationResponses.submittedAt), asc(publicationResponses.responseId))
    .all()
    .map((row) => ({
      responseId: row.responseId,
      body: JSON.parse(row.bodyJson) as unknown,
      submittedAt: row.submittedAt,
      collectedAt: row.collectedAt,
    }));
}

/**
 * 기능별 Zod 스키마로 응답을 검증해 통과/실패로 나눈다.
 * 실패 건은 reason과 원본 body를 함께 보존한다 — 없는 데이터를 추정해 채우지 않는다.
 */
export function partitionResponses<T>(
  rows: CollectedResponse[],
  schema: ZodType<T>,
): PartitionedResponses<T> {
  const accepted: PartitionedResponses<T>["accepted"] = [];
  const rejected: PartitionedResponses<T>["rejected"] = [];
  for (const row of rows) {
    const parsed = schema.safeParse(row.body);
    if (parsed.success) {
      accepted.push({ responseId: row.responseId, submittedAt: row.submittedAt, data: parsed.data });
    } else {
      rejected.push({
        responseId: row.responseId,
        submittedAt: row.submittedAt,
        body: row.body,
        reason: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", "),
      });
    }
  }
  return { accepted, rejected };
}
