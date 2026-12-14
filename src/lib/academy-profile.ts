import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { runOfficialOperation } from "./official";
import type { OwnerSession } from "./session";

/**
 * 사이드바에 보여줄 학원 이름과 로고.
 * 진실의 원천은 모두출첵의 계정 정보(Open API GET /v1/account)이고,
 * 여기서는 화면 표시용 캐시(app_settings)만 둔다. 캐시가 오래됐을 때만 다시 조회한다.
 * 캐시는 로그인 계정별로 따로 둔다.
 */
const cacheKey = (account: string) => `academy-profile:${account}`;
const CACHE_TTL_MS = 60 * 60 * 1000;

export type AcademyProfile = {
  name: string;
  /** 업로드된 학원 로고(S3 절대 URL). 기본 이미지 같은 상대 경로는 로고로 쓰지 않고 null. */
  logoUrl: string | null;
};

const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  profile_image_url: z.string().max(2048).nullish(),
});
const cacheSchema = z.object({
  name: z.string().min(1),
  logoUrl: z.string().regex(/^https:\/\//).nullable(),
  fetchedAt: z.number(),
});

function readCache(account: string): (AcademyProfile & { fetchedAt: number }) | null {
  const row = getDb().select({ valueJson: appSettings.valueJson }).from(appSettings)
    .where(eq(appSettings.key, cacheKey(account))).get();
  if (!row) return null;
  const parsed = cacheSchema.safeParse(JSON.parse(row.valueJson));
  return parsed.success ? parsed.data : null;
}

function writeCache(account: string, profile: AcademyProfile) {
  const values = {
    valueJson: JSON.stringify({ ...profile, fetchedAt: Date.now() }),
    updatedAt: new Date(),
  };
  getDb().insert(appSettings).values({ key: cacheKey(account), ...values })
    .onConflictDoUpdate({ target: appSettings.key, set: values }).run();
}

/** 학원 이름·로고를 돌려준다. 조회 실패 시 오래된 캐시라도 쓰고, 캐시마저 없으면 null. */
export async function academyProfile(session: OwnerSession): Promise<AcademyProfile | null> {
  const cached = readCache(session.account);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { name: cached.name, logoUrl: cached.logoUrl };
  }
  try {
    const view = await runOfficialOperation(session, "account.get", {});
    const raw = profileSchema.parse(view.data);
    const logoUrl = raw.profile_image_url && /^https:\/\//.test(raw.profile_image_url)
      ? raw.profile_image_url
      : null;
    const profile = { name: raw.name, logoUrl };
    writeCache(session.account, profile);
    return profile;
  } catch {
    return cached ? { name: cached.name, logoUrl: cached.logoUrl } : null;
  }
}
