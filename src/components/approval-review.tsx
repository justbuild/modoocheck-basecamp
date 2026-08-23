"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Inbox, LoaderCircle, RefreshCw, ShieldCheck, TriangleAlert, Unplug, X } from "lucide-react";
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
  "students.update": "학생 정보 수정",
  "groups.create": "그룹 추가",
  "groups.update": "그룹 이름 변경",
  "groups.delete": "그룹 삭제",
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
                      <span>{sideEffect}</span>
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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function refreshNow() {
    setRefreshing(true);
    try {
      await refresh();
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
    </div>
  );
}
