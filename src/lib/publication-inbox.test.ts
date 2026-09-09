import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { listPublicationResponses } from "./agent-api";
import {
  countCollectedByPublication,
  partitionResponses,
  readCollectedResponses,
  syncPublicationResponses,
} from "./publication-inbox";

type FetchPage = typeof listPublicationResponses;

let sqlite: Database.Database;
let db: ReturnType<typeof drizzle>;

beforeEach(() => {
  sqlite = new Database(":memory:");
  // drizzle/0003_purple_multiple_man.sql과 같은 구조.
  sqlite.exec(`
    CREATE TABLE publication_responses (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      owner_account text NOT NULL,
      publication_id text NOT NULL,
      response_id integer NOT NULL,
      body_json text NOT NULL,
      submitted_at text NOT NULL,
      collected_at integer NOT NULL
    );
    CREATE UNIQUE INDEX publication_responses_pub_response_ux
      ON publication_responses (publication_id, response_id);
  `);
  db = drizzle(sqlite);
});

afterEach(() => {
  sqlite.close();
});

const PUBLICATION_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ACCOUNT = "owner-a";

/** Agent API 우편함처럼 submitted_at 오름차순 offset 페이징을 흉내 낸다. */
function fakeMailbox(bodies: unknown[]): FetchPage {
  return async (_ownerToken, _publicationId, page = {}) => {
    const offset = page.offset ?? 0;
    const limit = page.limit ?? 50;
    return {
      responses: bodies.slice(offset, offset + limit).map((body, index) => ({
        response_id: offset + index + 1,
        body,
        submitted_at: new Date(Date.UTC(2026, 7, 27) + (offset + index) * 1000).toISOString(),
      })),
      total: bodies.length,
    };
  };
}

describe("syncPublicationResponses", () => {
  it("여러 페이지를 끝까지 회수해 로컬 사본에 쌓는다", async () => {
    const bodies = Array.from({ length: 450 }, (_, index) => ({ score: index }));
    const result = await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox(bodies));

    expect(result).toEqual({ publicationId: PUBLICATION_ID, total: 450, added: 450, collected: 450 });
    const rows = readCollectedResponses(db, OWNER_ACCOUNT, PUBLICATION_ID);
    expect(rows).toHaveLength(450);
    expect(rows[0].body).toEqual({ score: 0 });
    expect(rows[449].body).toEqual({ score: 449 });
  });

  it("다시 회수하면 겹침 구간을 다시 읽어도 중복 없이 새 응답만 추가한다", async () => {
    const bodies: unknown[] = Array.from({ length: 30 }, (_, index) => ({ score: index }));
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox(bodies));

    bodies.push({ score: 30 }, { score: 31 });
    const second = await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox(bodies));

    expect(second.added).toBe(2);
    expect(second.collected).toBe(32);
    expect(readCollectedResponses(db, OWNER_ACCOUNT, PUBLICATION_ID)).toHaveLength(32);
  });

  it("총량이 커도 더 읽을 응답이 없으면 멈춘다 (무한 반복 금지)", async () => {
    // 우편함이 total은 10이라고 하면서 실제로는 3건만 돌려주는 비정상 상황.
    const broken: FetchPage = vi.fn(async () => ({
      responses: [1, 2, 3].map((n) => ({
        response_id: n,
        body: { n },
        submitted_at: `2026-08-27T00:00:0${n}.000Z`,
      })),
      total: 10,
    }));
    const result = await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, broken);

    expect(result.collected).toBe(3);
    expect(broken).toHaveBeenCalledTimes(2); // 진전이 없음을 확인하고 즉시 종료
  });

  it("body가 배열이거나 null이어도 그대로 보관한다", async () => {
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox([[1, 2], null]));
    const rows = readCollectedResponses(db, OWNER_ACCOUNT, PUBLICATION_ID);
    expect(rows[0].body).toEqual([1, 2]);
    expect(rows[1].body).toBeNull();
  });
});

describe("countCollectedByPublication", () => {
  it("게시물별 사본 개수를 집계한다", async () => {
    const other = "22222222-2222-4222-8222-222222222222";
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox([{ a: 1 }, { a: 2 }]));
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", other, fakeMailbox([{ b: 1 }]));

    const counts = countCollectedByPublication(db, OWNER_ACCOUNT);
    expect(counts.get(PUBLICATION_ID)).toBe(2);
    expect(counts.get(other)).toBe(1);
  });

  it("다른 계정으로 회수한 응답은 보이지 않고 개수도 분리된다", async () => {
    const otherAccount = "owner-b";
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox([{ a: 1 }]));

    expect(readCollectedResponses(db, otherAccount, PUBLICATION_ID)).toEqual([]);
    expect(countCollectedByPublication(db, otherAccount).get(PUBLICATION_ID)).toBeUndefined();

    const otherPage: FetchPage = async () => ({
      responses: [{
        response_id: 2,
        body: { b: 1 },
        submitted_at: "2026-08-27T00:00:02.000Z",
      }],
      total: 1,
    });
    await syncPublicationResponses(db, otherAccount, "token", PUBLICATION_ID, otherPage);

    expect(readCollectedResponses(db, OWNER_ACCOUNT, PUBLICATION_ID)[0].body).toEqual({ a: 1 });
    expect(readCollectedResponses(db, otherAccount, PUBLICATION_ID)[0].body).toEqual({ b: 1 });
    expect(countCollectedByPublication(db, OWNER_ACCOUNT).get(PUBLICATION_ID)).toBe(1);
    expect(countCollectedByPublication(db, otherAccount).get(PUBLICATION_ID)).toBe(1);
  });
});

describe("partitionResponses", () => {
  it("기능 스키마 검증을 통과한 응답과 실패한 응답을 나누고, 실패 건을 버리지 않는다", async () => {
    await syncPublicationResponses(db, OWNER_ACCOUNT, "token", PUBLICATION_ID, fakeMailbox([
      { student: "김하늘", score: 90 },
      { student: "이바다" }, // score 누락 → 검증 실패
      "손상된 값", // 객체가 아님 → 검증 실패
    ]));
    const rows = readCollectedResponses(db, OWNER_ACCOUNT, PUBLICATION_ID);
    const schema = z.object({ student: z.string(), score: z.number() });

    const { accepted, rejected } = partitionResponses(rows, schema);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].data).toEqual({ student: "김하늘", score: 90 });
    expect(rejected).toHaveLength(2);
    expect(rejected[0].reason).toContain("score");
    expect(rejected[1].body).toBe("손상된 값");
  });
});
