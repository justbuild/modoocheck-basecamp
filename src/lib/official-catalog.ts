import { z } from "zod";

/**
 * Basecamp 화면이 사용할 수 있는 공식 모두출첵 작업의 허용 목록.
 * 모든 작업은 모두출첵 Open API(https://open-api.modoocheck.com/docs)의 기능 하나에 대응하고,
 * 원장이 연결한 API 키로 호출된다. 여기에 없는 작업은 BFF가 거절한다.
 *
 * 작업마다 `scope`(필요한 키 권한)를 적는다. 이 목록의 scope를 모은 것이 Basecamp가 키에
 * 요구하는 권한이며(REQUIRED_SCOPES), 키에 없으면 연결 화면이 "권한 추가"를 안내한다.
 * 입력·응답의 칸 이름은 Open API 명세 그대로 snake_case를 쓴다.
 */
const studentId = z.string().regex(/^[0-9a-fA-F-]{32,36}$/);
const groupId = z.string().regex(/^[1-9][0-9]{0,9}$/);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OFFICIAL_OPERATIONS = {
  "account.get": {
    kind: "READ",
    scope: "users:read",
    snapshotKey: null,
    method: "GET",
    path: "/account",
    input: z.object({}).strict(),
  },
  "students.list": {
    kind: "READ",
    scope: "students:read",
    snapshotKey: "students",
    method: "GET",
    path: "/students",
    input: z.object({
      query: z.object({
        is_resting: z.boolean().optional(),
        group_id: groupId.optional(),
        sort: z.enum(["name", "grade"]).optional(),
      }).strict().optional(),
    }).strict(),
  },
  "groups.list": {
    kind: "READ",
    scope: "groups:read",
    snapshotKey: "groups",
    method: "GET",
    path: "/groups",
    input: z.object({
      query: z.object({}).strict().optional(),
    }).strict(),
  },
  "attendances.list": {
    kind: "READ",
    scope: "attendances:read",
    snapshotKey: "attendances",
    method: "GET",
    path: "/attendances",
    input: z.object({
      // 한 번에 조회할 수 있는 기간은 최대 366일이다.
      query: z.object({ start_date: ymd, end_date: ymd }).strict(),
    }).strict(),
  },
  "students.detail": {
    kind: "READ",
    scope: "students:read",
    snapshotKey: null,
    method: "GET",
    path: "/students/{student_id}",
    input: z.object({
      params: z.object({ student_id: studentId }).strict(),
    }).strict(),
  },
  "students.create": {
    kind: "WRITE",
    scope: "students:write",
    snapshotKey: null,
    method: "POST",
    path: "/students",
    input: z.object({
      body: z.object({
        name: z.string().min(1).max(20),
        contacts: z.array(z.object({
          name: z.string().regex(/^[^:]+$/).max(20).optional(),
          phone: z.string().regex(/^0[0-9]{1,2}-?[0-9]{3,4}-?[0-9]{4}$/),
        }).strict()).max(3).optional(),
        group_id: groupId.nullable().optional(),
        school_grade: z.number().int().min(1).max(99).nullable().optional(),
        school_class: z.string().max(10).nullable().optional(),
        school_number: z.number().int().min(1).max(9999).nullable().optional(),
      }).strict(),
    }).strict(),
  },
  "students.update": {
    kind: "WRITE",
    scope: "students:write",
    snapshotKey: null,
    method: "PATCH",
    path: "/students/{student_id}",
    input: z.object({
      params: z.object({ student_id: studentId }).strict(),
      body: z.object({
        name: z.string().min(1).max(20).optional(),
        group_ids: z.array(groupId).max(50).optional(),
        is_resting: z.boolean().optional(),
      }).strict(),
    }).strict(),
  },
  "groups.create": {
    kind: "WRITE",
    scope: "groups:write",
    snapshotKey: null,
    method: "POST",
    path: "/groups",
    input: z.object({
      body: z.object({ name: z.string().min(1).max(100) }).strict(),
    }).strict(),
  },
  "groups.update": {
    kind: "WRITE",
    scope: "groups:write",
    snapshotKey: null,
    method: "PATCH",
    path: "/groups/{group_id}",
    input: z.object({
      params: z.object({ group_id: groupId }).strict(),
      body: z.object({ name: z.string().min(1).max(100) }).strict(),
    }).strict(),
  },
  "groups.delete": {
    kind: "WRITE",
    scope: "groups:write",
    snapshotKey: null,
    method: "DELETE",
    path: "/groups/{group_id}",
    input: z.object({
      params: z.object({ group_id: groupId }).strict(),
    }).strict(),
  },
} as const;

export type OfficialOperationId = keyof typeof OFFICIAL_OPERATIONS;

/** Basecamp가 API 키에 요구하는 권한 전체. 작업 목록의 scope에서 자동으로 모은다. */
export const REQUIRED_SCOPES: string[] = [
  ...new Set(Object.values(OFFICIAL_OPERATIONS).map((operation) => operation.scope)),
].sort();

export function isOfficialOperation(value: string): value is OfficialOperationId {
  return Object.hasOwn(OFFICIAL_OPERATIONS, value);
}

export function officialOperation(id: OfficialOperationId) {
  return OFFICIAL_OPERATIONS[id];
}

/** path 템플릿의 {param} 자리를 검증된 params 값으로 치환한다. */
export function resolveOperationPath(template: string, params: Record<string, unknown> = {}): string {
  return template.replace(/\{([A-Za-z_]+)\}/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined || value === null || String(value).length === 0) {
      throw new Error(`경로 매개변수 ${name} 값이 없습니다.`);
    }
    return encodeURIComponent(String(value));
  });
}

/** 학생 목록 스냅샷 항목 — 알 수 없는 필드는 무시하고 표시에 필요한 것만 통과시킨다. */
export const studentRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  is_resting: z.boolean().optional(),
  group_names: z.array(z.string()).default([]),
  primary_contact_phone: z.string().nullish(),
  created_at: z.string().nullish(),
}).loose();
export type StudentRow = z.infer<typeof studentRowSchema>;

/** 전화번호에서 숫자만 남겨 뒤 4자리를 돌려준다. 숫자가 없으면 null. */
export function contactTail(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length > 0 ? digits.slice(-4) : null;
}

/** 출결 기록 스냅샷 항목. type은 enter(등원)·exit(하원)·skip(결석). */
export const attendanceRecordSchema = z.object({
  student_id: z.string(),
  date: ymd,
  type: z.string().optional(),
}).loose();

/**
 * 출결 스냅샷에서 학생별 최근 출석일(YYYY-MM-DD)을 계산한다.
 * skip(결석)은 출석으로 세지 않는다.
 */
export function lastAttendanceByStudent(data: unknown): Record<string, string> {
  const latest = new Map<string, string>();
  if (!Array.isArray(data)) return {};
  for (const item of data) {
    const parsed = attendanceRecordSchema.safeParse(item);
    if (!parsed.success) continue;
    if (parsed.data.type === "skip") continue;
    const previous = latest.get(parsed.data.student_id);
    if (!previous || parsed.data.date > previous) latest.set(parsed.data.student_id, parsed.data.date);
  }
  return Object.fromEntries(latest);
}

/** 학생 상세 조회 응답 — 표시에 필요한 필드만 좁혀 통과시키고 나머지는 무시한다. */
export const studentDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  is_resting: z.boolean().optional(),
  group_names: z.array(z.string()).default([]),
  school_grade: z.number().int().nullish(),
  school_class: z.string().nullish(),
  school_number: z.number().int().nullish(),
  birthday: z.string().nullish(),
  school_name: z.string().nullish(),
  gender: z.string().nullish(),
  phone: z.string().nullish(),
  address: z.string().nullish(),
  enrolled_date: z.string().nullish(),
  left_date: z.string().nullish(),
  memo: z.string().nullish(),
  contacts: z.array(z.object({
    id: z.string(),
    name: z.string().nullish(),
    phone: z.string().nullish(),
  }).loose()).default([]),
}).loose();
export type StudentDetail = z.infer<typeof studentDetailSchema>;

/** 그룹 목록 스냅샷 항목. */
export const groupRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  student_count: z.number().int().optional(),
}).loose();
export type GroupRow = z.infer<typeof groupRowSchema>;

export function parseSnapshotRows<T>(data: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(data)) return [];
  const rows: T[] = [];
  for (const item of data) {
    const parsed = schema.safeParse(item);
    if (parsed.success) rows.push(parsed.data);
  }
  return rows;
}
