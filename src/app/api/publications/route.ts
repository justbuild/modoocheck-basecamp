import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { listPublications } from "@/lib/agent-api";
import { apiError, unauthorized } from "@/lib/http";
import { countCollectedByPublication } from "@/lib/publication-inbox";
import { currentOwnerSession } from "@/lib/session";

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
});

/**
 * 발행된 학생 게시물 목록.
 * Agent API의 목록에 로컬로 회수해 둔 응답 개수(collected_count)를 붙여 돌려준다.
 */
export async function GET(request: Request) {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const params = pageSchema.parse({
      limit: new URL(request.url).searchParams.get("limit") ?? undefined,
      offset: new URL(request.url).searchParams.get("offset") ?? undefined,
    });
    const { publications } = await listPublications(session.ownerToken, params);
    const collected = countCollectedByPublication(getDb(), session.account);
    return NextResponse.json({
      publications: publications.map((publication) => ({
        ...publication,
        collected_count: collected.get(publication.publication_id) ?? 0,
      })),
      limit: params.limit,
      offset: params.offset,
      has_more: publications.length === params.limit,
    });
  } catch (error) {
    return apiError(error);
  }
}
