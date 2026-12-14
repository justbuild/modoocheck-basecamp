import { describe, expect, it } from "vitest";
import {
  contactTail,
  groupRowSchema,
  isOfficialOperation,
  lastAttendanceByStudent,
  OFFICIAL_OPERATIONS,
  officialOperation,
  parseSnapshotRows,
  REQUIRED_SCOPES,
  resolveOperationPath,
  studentDetailSchema,
  studentRowSchema,
} from "./official-catalog";

const STUDENT_ID = "c88515ccf5a011efa0cc0ae448ca5109";

describe("official operation allowlist", () => {
  it("허용 목록에 있는 작업만 통과시킨다", () => {
    expect(isOfficialOperation("students.list")).toBe(true);
    expect(isOfficialOperation("groups.delete")).toBe(true);
    expect(isOfficialOperation("attendances.list")).toBe(true);
    expect(isOfficialOperation("students.bulk-delete")).toBe(false);
    expect(isOfficialOperation("devices.push-send")).toBe(false);
    expect(isOfficialOperation("")).toBe(false);
  });

  it("조회 작업은 스냅샷 키를 갖고 변경 작업은 갖지 않는다", () => {
    expect(officialOperation("students.list")).toMatchObject({ kind: "READ", snapshotKey: "students" });
    expect(officialOperation("groups.list")).toMatchObject({ kind: "READ", snapshotKey: "groups" });
    expect(officialOperation("groups.create").snapshotKey).toBeNull();
  });

  it("계약에 없는 필드가 섞인 입력을 거절한다", () => {
    const input = officialOperation("groups.create").input;
    expect(() => input.parse({ body: { name: "월수금반" } })).not.toThrow();
    expect(() => input.parse({ body: { name: "월수금반", tenantId: "override" } })).toThrow();
    expect(() => input.parse({ body: { name: "" } })).toThrow();
  });

  it("학생 등록은 Open API 형식의 연락처(이름·전화)를 받는다", () => {
    const input = officialOperation("students.create").input;
    expect(() => input.parse({ body: { name: "홍길동", contacts: [{ name: "보호자", phone: "01012345678" }] } })).not.toThrow();
    expect(() => input.parse({ body: { name: "홍길동", contacts: [{ phone: "010-1234-5678" }] } })).not.toThrow();
    // 전화 형식이 틀리거나, 이름이 20자를 넘거나, 옛 형식(문자열 연락처)이면 거절한다.
    expect(() => input.parse({ body: { name: "홍길동", contacts: [{ phone: "12345" }] } })).toThrow();
    expect(() => input.parse({ body: { name: "가".repeat(21) } })).toThrow();
    expect(() => input.parse({ body: { name: "홍길동", contacts: ["new:보호자:01012345678:1"] } })).toThrow();
  });

  it("출결 조회는 YYYY-MM-DD 기간을 요구한다", () => {
    const input = officialOperation("attendances.list").input;
    expect(() => input.parse({ query: { start_date: "2026-01-01", end_date: "2026-12-14" } })).not.toThrow();
    expect(() => input.parse({ query: { start_date: "20260101", end_date: "20261214" } })).toThrow();
    expect(() => input.parse({ query: { start_date: "2026-01-01" } })).toThrow();
  });
});

describe("required scopes", () => {
  it("작업 목록의 scope를 중복 없이 모은다", () => {
    expect(REQUIRED_SCOPES).toEqual([
      "attendances:read", "groups:read", "groups:write", "students:read", "students:write", "users:read",
    ]);
  });

  it("조회 작업은 :read, 변경 작업은 :write 권한을 요구한다", () => {
    for (const operation of Object.values(OFFICIAL_OPERATIONS)) {
      expect(operation.scope.endsWith(operation.kind === "READ" ? ":read" : ":write")).toBe(true);
    }
  });
});

describe("resolveOperationPath", () => {
  it("path 템플릿의 매개변수를 URL-인코딩해 치환한다", () => {
    expect(resolveOperationPath("/groups/{group_id}", { group_id: "7" })).toBe("/groups/7");
    expect(resolveOperationPath("/students/{student_id}", { student_id: "a/b" })).toBe("/students/a%2Fb");
    expect(resolveOperationPath("/groups", {})).toBe("/groups");
  });

  it("매개변수 값이 없으면 거절한다", () => {
    expect(() => resolveOperationPath("/groups/{group_id}", {})).toThrow();
    expect(() => resolveOperationPath("/groups/{group_id}", { group_id: "" })).toThrow();
  });

  it("모든 허용 작업은 Open API 호출 정보를 갖는다", () => {
    for (const operation of Object.values(OFFICIAL_OPERATIONS)) {
      expect(operation.method).toMatch(/^(GET|POST|PATCH|DELETE)$/);
      // 경로는 /v1 뒤 부분만 적는다. 내부 주소(/service/...)를 쓰면 안 된다.
      expect(operation.path.startsWith("/")).toBe(true);
      expect(operation.path.startsWith("/service/")).toBe(false);
      expect(operation.path.startsWith("/v1")).toBe(false);
    }
  });
});

describe("student detail parsing", () => {
  it("상세 응답에서 모르는 필드는 무시하고 필수 필드만 요구한다", () => {
    const parsed = studentDetailSchema.parse({
      id: STUDENT_ID, name: "홍길동", group_names: ["월수금"], memo: "메모", unknown_field: 1,
      contacts: [{ id: "3", name: "어머니", phone: "01012345678" }],
    });
    expect(parsed).toMatchObject({ id: STUDENT_ID, name: "홍길동", group_names: ["월수금"] });
    expect(parsed.contacts).toEqual([{ id: "3", name: "어머니", phone: "01012345678" }]);
    expect(() => studentDetailSchema.parse({ name: "id 없음" })).toThrow();
  });

  it("연락처와 그룹이 빠진 응답은 빈 목록으로 채운다", () => {
    const parsed = studentDetailSchema.parse({ id: STUDENT_ID, name: "홍길동" });
    expect(parsed.contacts).toEqual([]);
    expect(parsed.group_names).toEqual([]);
  });

  it("학생 상세 조회 작업은 student_id 경로 매개변수만 받는다", () => {
    const operation = officialOperation("students.detail");
    expect(operation).toMatchObject({ kind: "READ", snapshotKey: null, method: "GET" });
    expect(() => operation.input.parse({ params: { student_id: STUDENT_ID } })).not.toThrow();
    expect(() => operation.input.parse({ params: {} })).toThrow();
    expect(() => operation.input.parse({ params: { student_id: "../account" } })).toThrow();
    expect(() => operation.input.parse({ params: { student_id: STUDENT_ID }, body: { name: "x" } })).toThrow();
  });
});

describe("snapshot row parsing", () => {
  it("모르는 필드가 있어도 학생 행을 통과시키고 깨진 행만 건너뛴다", () => {
    const rows = parseSnapshotRows([
      { id: STUDENT_ID, name: "홍길동", group_names: ["월수금", "화목"], school_grade: 3, unknown_field: true },
      { name: "id 없음" },
      "문자열",
    ], studentRowSchema);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: STUDENT_ID, name: "홍길동", group_names: ["월수금", "화목"] });
  });

  it("그룹 행은 id와 name을 요구한다", () => {
    const rows = parseSnapshotRows([
      { id: "7", name: "월수금반", student_count: 12 },
      { name: "id 없음" },
    ], groupRowSchema);
    expect(rows).toEqual([{ id: "7", name: "월수금반", student_count: 12 }]);
  });

  it("배열이 아닌 스냅샷은 빈 목록으로 처리한다", () => {
    expect(parseSnapshotRows({ data: [] }, groupRowSchema)).toEqual([]);
    expect(parseSnapshotRows(null, groupRowSchema)).toEqual([]);
  });
});

describe("contactTail", () => {
  it("전화번호 뒤 4자리만 남긴다", () => {
    expect(contactTail("010-1234-5678")).toBe("5678");
    expect(contactTail("01012345678")).toBe("5678");
    expect(contactTail("123")).toBe("123");
    expect(contactTail("")).toBeNull();
    expect(contactTail(null)).toBeNull();
    expect(contactTail(undefined)).toBeNull();
  });
});

describe("lastAttendanceByStudent", () => {
  it("학생별 가장 최근 출석일을 고르고 결석(skip)은 제외한다", () => {
    const data = [
      { student_id: "a", date: "2026-08-10", type: "enter" },
      { student_id: "a", date: "2026-08-18", type: "exit" },
      { student_id: "a", date: "2026-08-20", type: "skip" },
      { student_id: "b", date: "2026-08-01", type: "enter" },
      { student_id: "c", date: "2026-08-20", type: "skip" },
    ];
    expect(lastAttendanceByStudent(data)).toEqual({ a: "2026-08-18", b: "2026-08-01" });
  });

  it("깨진 기록과 이상한 날짜는 걸러낸다", () => {
    const data = [
      { student_id: "a", date: "오늘", type: "enter" },
      { date: "2026-08-20" },
      "문자열",
      { student_id: "a", date: "2026-08-19", type: "enter" },
    ];
    expect(lastAttendanceByStudent(data)).toEqual({ a: "2026-08-19" });
  });

  it("배열이 아니면 빈 결과를 돌려준다", () => {
    expect(lastAttendanceByStudent(null)).toEqual({});
    expect(lastAttendanceByStudent({})).toEqual({});
  });
});
