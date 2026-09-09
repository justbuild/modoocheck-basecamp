import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { apiError, unauthorized } from "@/lib/http";
import { readCollectedResponses, syncPublicationResponses } from "@/lib/publication-inbox";
import { audit, currentOwnerSession } from "@/lib/session";

const publicationIdSchema = z.string().uuid();

/**
 * 회수해 둔 응답 로컬 사본 조회.
 * body는 학생 페이지가 보낸 JSON 그대로이며, 화면 기능이 자기 Zod 스키마로 검증해 사용한다.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const publicationId = publicationIdSchema.parse((await context.params).id);
    const responses = readCollectedResponses(getDb(), session.account, publicationId);
    return NextResponse.json({
      responses: responses.map((response) => ({
        response_id: response.responseId,
        body: response.body,
        submitted_at: response.submittedAt,
        collected_at: response.collectedAt.toISOString(),
      })),
    });
  } catch (error) {
    return apiError(error);
  }
}

/** Agent API 우편함에서 새 응답을 회수해 로컬 사본에 추가한다. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const publicationId = publicationIdSchema.parse((await context.params).id);
    const result = await syncPublicationResponses(getDb(), session.account, session.ownerToken, publicationId);
    audit("PUBLICATION_RESPONSES_SYNCED", session.account, null, {
      publication_id: publicationId,
      added: result.added,
      collected: result.collected,
      total: result.total,
    });
    return NextResponse.json({
      publication_id: publicationId,
      total: result.total,
      added: result.added,
      collected: result.collected,
    });
  } catch (error) {
    return apiError(error);
  }
}
