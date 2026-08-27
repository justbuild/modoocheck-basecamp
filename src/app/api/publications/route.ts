import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { listPublications } from "@/lib/agent-api";
import { apiError, unauthorized } from "@/lib/http";
import { countCollectedByPublication } from "@/lib/publication-inbox";
import { currentOwnerSession } from "@/lib/session";

/**
 * 발행된 학생 게시물 목록.
 * Agent API의 목록에 로컬로 회수해 둔 응답 개수(collected_count)를 붙여 돌려준다.
 */
export async function GET() {
  try {
    const session = await currentOwnerSession();
    if (!session) return unauthorized();
    const { publications } = await listPublications(session.ownerToken);
    const collected = countCollectedByPublication(getDb());
    return NextResponse.json({
      publications: publications.map((publication) => ({
        ...publication,
        collected_count: collected.get(publication.publication_id) ?? 0,
      })),
    });
  } catch (error) {
    return apiError(error);
  }
}
