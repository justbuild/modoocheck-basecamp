"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { ConnectionHelp, connectionTitle } from "@/components/connection-help";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useConnection } from "@/components/use-connection";
import { scopeLabel } from "@/lib/connection-shared";

const KEYS_PAGE_URL = "https://open-api.modoocheck.com/keys";

/** 설정 → 모두출첵 연결 화면의 본문. 지금 상태와 다음에 할 일을 보여준다. */
export function ConnectionCard() {
  const { status, busy, refresh } = useConnection();
  const key = status?.state === "connected" ? status.key : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>{status ? connectionTitle(status) : "연결 상태 확인 중"}</CardTitle>
              <CardDescription>학생·출결 같은 공식 정보는 이 연결을 통해서만 불러옵니다.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => refresh()} disabled={busy}>
              <RefreshCw className={busy ? "animate-spin" : undefined} />다시 확인
            </Button>
          </div>
        </CardHeader>
        <CardContent><ConnectionHelp /></CardContent>
      </Card>

      {key && (
        <Card>
          <CardHeader>
            <CardTitle>연결 내용</CardTitle>
            <CardDescription>이 컴퓨터가 모두출첵에서 할 수 있는 일과, 접속이 허용된 인터넷 주소입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <dt className="w-28 shrink-0 text-muted-foreground">연결 키</dt>
                <dd className="min-w-0 flex-1"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{key.keyPrefix}…</code></dd>
              </div>
              <div className="flex items-start gap-3">
                <dt className="w-28 shrink-0 text-muted-foreground">할 수 있는 일</dt>
                <dd className="min-w-0 flex-1">
                  {key.scopes.map((scope) => <Badge key={scope} variant="secondary" className="mb-1 mr-1">{scopeLabel(scope)}</Badge>)}
                </dd>
              </div>
              <div className="flex items-start gap-3">
                <dt className="w-28 shrink-0 text-muted-foreground">허용된 주소</dt>
                <dd className="min-w-0 flex-1 space-y-1">
                  {key.allowedIps.map((entry) => (
                    <p key={entry} className="flex items-center gap-2 tabular-nums">
                      {entry.replace(/\/(32|128)$/, "")}
                      {key.registeredIp && entry.split("/")[0] === key.registeredIp && <Badge variant="outline">이 컴퓨터</Badge>}
                    </p>
                  ))}
                </dd>
              </div>
            </dl>
            <p className="mt-5 text-xs text-muted-foreground">
              인터넷 주소가 바뀌면 화면에 안내 창이 뜨고, 버튼 하나로 새 주소가 등록됩니다. 키 일시 정지·폐기와
              사용 기록 확인은 모두출첵 Open API 키 관리 화면에서 할 수 있습니다.
            </p>
            <a
              href={KEYS_PAGE_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium underline-offset-2 hover:underline"
            >
              키 관리 화면 열기<ExternalLink className="size-3.5" />
            </a>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
