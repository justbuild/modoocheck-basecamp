"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, History, Inbox, LoaderCircle, RefreshCw, ShieldCheck, TriangleAlert, Unplug, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { notifyOfficialDataChanged } from "@/lib/official-refresh";
import { usePendingApprovals } from "@/lib/pending-approval";
import type { PendingApprovalItem } from "@/lib/pending-approval";

type Decision = "APPROVE" | "REJECT";
type DecisionResult = "APPROVED" | "REJECTED";

// 이 목록의 자동 확인 주기. 탭으로 돌아오면 훅이 즉시 다시 확인한다.
const POLL_INTERVAL_MS = 5000;
// 남은 시간이 이 값 아래로 떨어지면 만료가 가깝다는 뜻으로 붉게 표시한다.
const EXPIRING_SOON_MS = 60 * 1000;

// Agent API가 주는 작업 ID(영문)를 원장이 바로 이해할 수 있는 말로 바꿔 보여준다.
// 목록에 없는 새 작업 ID는 원문을 그대로 보여준다.
const OPERATION_LABELS: Record<string, string> = {
  "students.create": "학생 등록",
  "students.bulk-create": "학생 여러 명 등록",
  "students.update": "학생 정보 수정",
  "students.update-fields": "학생 정보 수정",
  "students.bulk-update": "학생 여러 명 정보 수정",
  "students.bulk-delete": "학생 삭제",
  "groups.create": "그룹 추가",
  "groups.bulk-create": "그룹 여러 개 추가",
  "groups.update": "그룹 이름 변경",
  "groups.delete": "그룹 삭제",
  "groups.bulk-delete": "그룹 여러 개 삭제",
  "attendances.bulk-create": "출결 기록 등록",
  "attendances.update": "출결 기록 수정",
  "attendances.delete": "출결 기록 삭제",
  "notices.create": "알림장 작성",
  "notices.update": "알림장 수정",
  "notices.delete": "알림장 삭제",
  "notices.send-approved-template": "알림톡·문자 발송",
  "teachers.create": "선생님 등록",
  "teachers.bulk-create": "선생님 여러 명 등록",
  "teachers.update": "선생님 정보 수정",
  "teachers.delete": "선생님 삭제",
  "teachers.bulk-delete": "선생님 여러 명 삭제",
  "teachers.reset-password": "선생님 비밀번호 초기화",
  "devices.delete": "출결 기기 삭제",
  "devices.push-send": "출결 기기로 알림 보내기",
  "devices.sync-start": "문자 기기 정보 맞추기 시작",
  "devices.sync-update": "문자 기기 정보 맞추기",
};

// AI 작업이 알려오는 부작용 문구(영문 코드·문장)를 원장이 바로 이해할 수 있는 말로 바꿔 보여준다.
// 목록에 없는 새 문구는 숨기지 않고 원문을 그대로 보여준다(정보 누락보다 어려운 원문이 낫다).
const SIDE_EFFECT_LABELS: Record<string, string> = {
  student_created: "학생이 새로 등록됩니다.",
  students_created: "학생이 새로 등록됩니다.",
  contacts_created: "보호자 연락처도 함께 등록됩니다.",
  students_updated: "학생 정보가 바뀝니다.",
  students_soft_deleted: "학생이 명단에서 삭제됩니다.",
  scheduled_tuitions_deactivated: "예약된 수강료 청구가 함께 중지됩니다.",
  contacts_redacted: "저장된 보호자 연락처가 지워집니다.",
  attendance_records_created: "출결 기록이 새로 등록됩니다.",
  attendance_updated: "출결 기록이 바뀝니다.",
  attendance_soft_deleted: "출결 기록이 삭제됩니다.",
  notice_created: "알림장이 새로 등록됩니다.",
  notice_updated: "알림장 내용이 바뀝니다.",
  notice_soft_deleted: "알림장이 삭제됩니다.",
  "channel:approved_alimtalk_with_sms_fallback": "알림톡으로 발송되고, 실패한 사람에게는 문자로 다시 보냅니다.",
  "recipient_count:target_count": "위 '대상' 인원 수만큼 메시지가 발송됩니다.",
  "cost_source:upstream_provider_result": "발송 요금은 실제 발송된 결과대로 계산됩니다.",
  irreversible_after_provider_acceptance: "발송이 시작되면 되돌릴 수 없습니다.",
  per_recipient_message_history: "받는 사람마다 발송 기록이 남습니다.",
  "Removes group-student mappings and resynchronizes affected students' primary group.":
    "그룹에 있던 학생들이 그룹에서 빠지고, 각 학생의 대표 그룹이 자동으로 정리됩니다.",
  "Sleeping a student deactivates scheduled tuition bills.":
    "학생을 휴원 처리하면 예약된 수강료 청구가 중지됩니다.",
  "Sleeping a student deactivates scheduled tuition bills; profile image changes revalidate CLUe face enrollment.":
    "학생을 휴원 처리하면 예약된 수강료 청구가 중지되고, 사진을 바꾸면 얼굴 인식 등록 정보가 새로 맞춰집니다.",
  "Creates a teacher login account with a generated temporary password.":
    "선생님 로그인 계정이 만들어지고 임시 비밀번호가 발급됩니다.",
  "Creates teacher login accounts with generated temporary passwords.":
    "선생님 로그인 계정이 만들어지고 임시 비밀번호가 발급됩니다.",
  "Replaces the teacher password with a generated temporary password.":
    "선생님 비밀번호가 새 임시 비밀번호로 바뀝니다.",
  "Sends a push notification to the tenant-owned device.":
    "학원에 등록된 출결 기기로 알림을 보냅니다.",
  "Triggers SMS terminal synchronization via push.":
    "문자 발송 기기와 정보 맞추기(동기화)를 시작합니다.",
  "Devices that do not respond within ten seconds after the response are deactivated by a delayed server task.":
    "10초 안에 응답하지 않는 기기는 잠시 후 자동으로 사용 중지됩니다.",
  "Sends the draft content to an external AI service for rewriting; no data is persisted.":
    "작성한 초안을 외부 AI에 보내 다듬습니다. 내용은 따로 저장되지 않습니다.",
};

function describeSideEffect(sideEffect: string) {
  return SIDE_EFFECT_LABELS[sideEffect] ?? sideEffect;
}

// 처리 이력의 결정·실행 상태를 원장이 이해할 수 있는 말로 보여준다.
const HISTORY_STATUS: Record<HistoryItem["status"], { label: string; variant: "default" | "destructive" | "outline" }> = {
  APPROVED: { label: "승인함", variant: "default" },
  REJECTED: { label: "거절함", variant: "destructive" },
  EXPIRED: { label: "시간 초과로 자동 취소됨", variant: "outline" },
};
const EXECUTION_STATUS: Record<string, string> = {
  EXECUTED: "실행 완료",
  FAILED: "실행 실패",
  RUNNING: "실행 중",
  UNKNOWN: "실행 확인 필요",
};

type HistoryItem = {
  request_id: string;
  operation_id: string;
  target_count: number;
  side_effects: string[];
  status: "APPROVED" | "REJECTED" | "EXPIRED";
  execution_status: "EXECUTED" | "FAILED" | "RUNNING" | "UNKNOWN" | null;
  decided_at: string;
  created_at: string;
};

function formatRemaining(expiresAt: string, now: number) {
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatCheckedAt(checkedAt: number) {
  return new Intl.DateTimeFormat("ko-KR", { timeStyle: "medium" }).format(new Date(checkedAt));
}

function formatDecidedAt(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return value;
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(time));
}

// 처리 이력: 이미 승인·거절했거나 시간이 지나 자동 취소된 요청을 최신순으로 보여준다.
function ApprovalHistorySection({ items, error }: { items: HistoryItem[]; error: string | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4 text-muted-foreground" />
          처리 이력
        </CardTitle>
        <CardDescription>이미 결정한 요청입니다. 최근 50건까지 보관됩니다.</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-muted-foreground">{error}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 처리한 요청이 없습니다.</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => {
              const status = HISTORY_STATUS[item.status];
              const executionLabel = item.execution_status ? EXECUTION_STATUS[item.execution_status] : null;
              return (
                <li key={item.request_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {OPERATION_LABELS[item.operation_id] ?? item.operation_id}
                      <span className="ml-2 text-xs font-normal tabular-nums text-muted-foreground">{item.target_count}건</span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatDecidedAt(item.decided_at)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {executionLabel && item.status === "APPROVED" && (
                      <Badge variant={item.execution_status === "FAILED" || item.execution_status === "UNKNOWN" ? "destructive" : "secondary"}>{executionLabel}</Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ApprovalCard({ approval, now, refresh }: {
  approval: PendingApprovalItem;
  now: number;
  refresh: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [result, setResult] = useState<DecisionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [executionWarning, setExecutionWarning] = useState(false);
  const [executed, setExecuted] = useState(false);
  const expiresAt = new Date(approval.expires_at).getTime();
  const expired = !Number.isFinite(expiresAt) || expiresAt <= now;
  const expiringSoon = !expired && expiresAt - now < EXPIRING_SOON_MS;
  const remainingText = formatRemaining(approval.expires_at, now);
  const operationLabel = OPERATION_LABELS[approval.operation_id];

  async function decide(decision: Decision) {
    setBusy(decision);
    setError(null);
    setExecutionWarning(false);
    try {
      const response = await fetch(`/api/approvals/${encodeURIComponent(approval.request_id)}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          challenge: approval.challenge,
          digest: approval.request_digest,
          operationId: approval.operation_id,
          targetCount: approval.target_count,
          expiresAt: approval.expires_at,
          decision,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error([body.error?.cause || "결정을 제출하지 못했습니다.", body.error?.resolution].filter(Boolean).join("\n"));
      setResult(body.status as DecisionResult);
      if (decision === "APPROVE") {
        if (body.execution?.status === "EXECUTED") {
          setExecuted(true);
          notifyOfficialDataChanged();
          router.refresh();
        } else if (body.execution_error || ["FAILED", "UNKNOWN", "APPROVED"].includes(body.execution?.status)) {
          setExecutionWarning(true);
        }
      }
      void refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "결정을 제출하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className={expired ? "opacity-60" : undefined}>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {operationLabel ?? "변경 요청 검토"}
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground">{approval.operation_id}</span>
            </CardTitle>
            <CardDescription className="mt-1">요청 내용과 부작용을 확인한 뒤 직접 결정하세요.</CardDescription>
          </div>
          <Badge variant={expired || expiringSoon ? "destructive" : "secondary"} className="shrink-0 tabular-nums">
            {expired ? "만료됨" : `남은 시간 ${remainingText}`}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {result && (
          <Alert>
            <ShieldCheck />
            <AlertTitle>{executed ? "승인 완료 — 작업이 바로 실행되었습니다." : result === "APPROVED" ? "승인 완료" : "거절 완료"}</AlertTitle>
            <AlertDescription>{executed ? "최신 데이터를 다시 불러옵니다." : result === "APPROVED" ? "AI 에이전트가 승인된 요청을 한 번만 실행합니다." : "이 요청은 실행되지 않습니다."}</AlertDescription>
          </Alert>
        )}
        {executionWarning && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>실행 확인 필요</AlertTitle>
            <AlertDescription>승인은 완료됐지만 실행이 확인되지 않았습니다. AI에게 상태 확인을 요청하세요.</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>제출 실패</AlertTitle>
            <AlertDescription className="whitespace-pre-line">{error}</AlertDescription>
          </Alert>
        )}
        <dl className="grid gap-x-5 gap-y-4 text-sm sm:grid-cols-[140px_1fr]">
          <div className="contents"><dt className="text-muted-foreground">대상</dt><dd className="font-medium tabular-nums">{approval.target_count}건</dd></div>
          <div className="contents">
            <dt className="text-muted-foreground">주의할 점</dt>
            <dd className="font-medium">
              {approval.side_effects.length > 0 ? (
                <ul className="space-y-1">
                  {approval.side_effects.map((sideEffect, index) => (
                    <li key={`${sideEffect}-${index}`} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      <span>{describeSideEffect(sideEffect)}</span>
                    </li>
                  ))}
                </ul>
              ) : "없음"}
            </dd>
          </div>
          <div className="contents"><dt className="text-muted-foreground">요청 ID</dt><dd className="break-all font-mono text-xs text-muted-foreground">{approval.request_id}</dd></div>
        </dl>
      </CardContent>
      <CardFooter className="gap-2 border-t pt-6">
        <Button onClick={() => decide("APPROVE")} disabled={expired || !!busy || !!result}>
          {busy === "APPROVE" ? <LoaderCircle className="animate-spin" /> : <Check />}
          승인
        </Button>
        <Button variant="destructive" onClick={() => decide("REJECT")} disabled={expired || !!busy || !!result}>
          {busy === "REJECT" ? <LoaderCircle className="animate-spin" /> : <X />}
          거절
        </Button>
      </CardFooter>
    </Card>
  );
}

export function ApprovalReview() {
  const { approvals, refresh, loading, connectionError, checkedAt } = usePendingApprovals(POLL_INTERVAL_MS);
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/approvals/history", { cache: "no-store" });
      const body = await response.json().catch(() => null) as { history?: HistoryItem[]; error?: { cause?: string } } | null;
      if (!response.ok) throw new Error(body?.error?.cause || "처리 이력을 불러오지 못했습니다.");
      setHistory(Array.isArray(body?.history) ? body.history : []);
      setHistoryError(null);
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "처리 이력을 불러오지 못했습니다.");
    }
  }, []);

  // 첫 진입 시와, 대기 목록 수가 바뀔 때(결정·만료·새 요청)마다 이력을 다시 불러온다.
  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory, approvals.length]);

  async function refreshNow() {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), loadHistory()]);
    } finally {
      setRefreshing(false);
    }
  }

  if (loading && approvals.length === 0) {
    return <Card><CardContent className="py-16 text-center"><LoaderCircle className="mx-auto size-9 animate-spin text-muted-foreground" /><p className="mt-4 font-medium">승인 요청을 불러오는 중입니다</p></CardContent></Card>;
  }

  if (connectionError) {
    return (
      <Card>
        <CardContent className="py-16 text-center">
          <Unplug className="mx-auto mb-4 size-9 text-destructive" />
          <p className="font-medium">승인 요청을 확인할 수 없습니다</p>
          <p className="mt-2 text-sm text-muted-foreground">{connectionError.cause}</p>
          {connectionError.resolution && <p className="mt-1 text-sm text-muted-foreground">{connectionError.resolution}</p>}
          <p className="mt-4 text-xs text-muted-foreground">연결이 복구되면 이 화면이 자동으로 다시 조회됩니다.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {approvals.length > 0 ? `검토 대기 ${approvals.length}건` : "새 요청이 오면 이 화면에 자동으로 표시됩니다"}
          {checkedAt && <span className="ml-2">· 마지막 확인 {formatCheckedAt(checkedAt)}</span>}
        </span>
        <Button variant="ghost" size="xs" onClick={refreshNow} disabled={refreshing} aria-label="지금 다시 확인">
          <RefreshCw className={refreshing ? "animate-spin" : undefined} />
          지금 확인
        </Button>
      </div>
      {approvals.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Inbox className="size-6" />
            </div>
            <p className="font-medium">열린 승인 요청이 없습니다</p>
            <p className="mt-2 text-sm text-muted-foreground">AI가 등록·수정·삭제 같은 중요한 작업을 요청하면 이 화면에 자동으로 표시됩니다.</p>
          </CardContent>
        </Card>
      ) : (
        approvals.map((approval) => (
          <ApprovalCard key={approval.request_id} approval={approval} now={now} refresh={refresh} />
        ))
      )}
      <ApprovalHistorySection items={history} error={historyError} />
    </div>
  );
}
