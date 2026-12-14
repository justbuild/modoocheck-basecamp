import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireApiKey } from "./connection";
import { getDb } from "@/db";
import { officialSnapshots } from "@/db/schema";
import { officialOperation, resolveOperationPath, type OfficialOperationId } from "./official-catalog";
import { callOpenApi } from "./open-api";
import { audit, type OwnerSession } from "./session";

const requestInputSchema = z.object({
  params: z.record(z.string(), z.unknown()).optional(),
  query: z.record(z.string(), z.unknown()).optional(),
  body: z.record(z.string(), z.unknown()).optional(),
});
export type OfficialRequestInput = z.infer<typeof requestInputSchema>;

export type OfficialRunView = {
  executionId: string;
  operation: string;
  kind: "READ" | "WRITE";
  status: "EXECUTED";
  /** 스냅샷 없이 바로 화면에 쓰는 조회(예: 학생 상세)의 응답 데이터. */
  data?: unknown;
};

/**
 * Basecamp 화면이 실행하는 공식 데이터 작업. 원장이 연결한 API 키로 모두출첵 Open API를 부른다.
 * 조회(READ)는 결과를 화면 표시용 스냅샷으로 저장한다.
 * 실패는 OpenApiError(모두출첵이 거절) 또는 ConnectionError(아직 연결 전)로 던져지고
 * BFF가 오류 응답으로 변환한다.
 */
export async function runOfficialOperation(
  session: OwnerSession,
  operationId: OfficialOperationId,
  input: OfficialRequestInput,
): Promise<OfficialRunView> {
  const operation = officialOperation(operationId);
  const request = requestInputSchema.parse(input);
  const executionId = randomUUID();
  const { data } = await callOpenApi(requireApiKey(session.account), {
    method: operation.method,
    path: resolveOperationPath(operation.path, request.params),
    query: request.query as Record<string, unknown> | undefined,
    body: request.body as Record<string, unknown> | undefined,
  });
  if (operation.kind === "READ" && operation.snapshotKey) {
    saveSnapshot(session.account, operation.snapshotKey, executionId, data);
  }
  audit("OFFICIAL_EXECUTED", session.account, executionId, {
    operation: operationId,
    kind: operation.kind,
  });
  const view: OfficialRunView = { executionId, operation: operationId, kind: operation.kind, status: "EXECUTED" };
  if (operation.kind === "READ" && !operation.snapshotKey) view.data = data;
  return view;
}

function saveSnapshot(ownerAccount: string, key: string, requestId: string, data: unknown) {
  const values = { requestId, dataJson: JSON.stringify(data), fetchedAt: new Date() };
  getDb().insert(officialSnapshots)
    .values({ ownerAccount, key, ...values })
    .onConflictDoUpdate({ target: [officialSnapshots.ownerAccount, officialSnapshots.key], set: values })
    .run();
}

export function readSnapshot(ownerAccount: string, key: string) {
  const row = getDb().select().from(officialSnapshots)
    .where(and(eq(officialSnapshots.ownerAccount, ownerAccount), eq(officialSnapshots.key, key))).get();
  if (!row) return null;
  return { data: JSON.parse(row.dataJson) as unknown, fetchedAt: row.fetchedAt, requestId: row.requestId };
}

/** 스냅샷이 maxAgeMs 안에 가져온 것이면 true. 렌더 함수의 순수성 규칙을 피하려고 여기 둔다. */
export function isSnapshotFresh(ownerAccount: string, key: string, maxAgeMs: number): boolean {
  const row = getDb().select({ fetchedAt: officialSnapshots.fetchedAt })
    .from(officialSnapshots)
    .where(and(eq(officialSnapshots.ownerAccount, ownerAccount), eq(officialSnapshots.key, key))).get();
  return row !== undefined && Date.now() - row.fetchedAt.getTime() < maxAgeMs;
}
