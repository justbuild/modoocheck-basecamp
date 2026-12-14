"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useConnection } from "@/components/use-connection";
import { Button } from "@/components/ui/button";
import { SCOPE_CONSENT_WARNINGS, scopeLabel, type ConnectionStatus } from "@/lib/connection-shared";
import { REQUIRED_SCOPES } from "@/lib/official-catalog";

/** 연결 상태를 원장이 읽는 한 줄 제목으로 바꾼다. */
export function connectionTitle(status: ConnectionStatus): string {
  switch (status.state) {
    case "connected": return "모두출첵과 연결되어 있습니다";
    case "needs_connect": return status.hasExistingKey ? "모두출첵과 다시 연결하기" : "모두출첵과 연결하기";
    case "ip_blocked": return "인터넷 주소가 바뀌었어요";
    case "scope_missing": return "권한을 추가해야 해요";
    case "blocked": return "모두출첵이 요청을 막고 있어요";
    case "unreachable": return "모두출첵에 연결하지 못했어요";
  }
}

function ScopeList({ scopes }: { scopes: string[] }) {
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm">
      {scopes.map((scope) => <li key={scope}>{scopeLabel(scope)}</li>)}
    </ul>
  );
}

function CheckLine({ checked, onChange, disabled, children }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
      />
      <span>{children}</span>
    </label>
  );
}

/**
 * 지금 연결 상태에 맞는 설명과 "다음에 누를 버튼 하나"를 보여준다.
 * 연결 안내 창과 설정 → 모두출첵 연결 화면이 함께 쓴다.
 * onDone은 안내 창에서만 넘긴다(연결이 끝난 뒤 창을 닫는 버튼).
 */
export function ConnectionHelp({ onDone }: { onDone?: () => void }) {
  const { status, busy, error, refresh, connect, allowIp, grantScopes } = useConnection();
  const [renewChecked, setRenewChecked] = useState(false);
  const [acknowledged, setAcknowledged] = useState<string[]>([]);

  if (!status) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle className="size-4 animate-spin" />연결 상태를 확인하는 중입니다…
      </p>
    );
  }

  let body: React.ReactNode;
  let action: React.ReactNode;

  switch (status.state) {
    case "connected":
      body = (
        <p className="flex items-center gap-2 text-sm text-emerald-600" role="status">
          <CircleCheck className="size-4 shrink-0" />모두출첵과 정상적으로 연결되어 있습니다.
        </p>
      );
      action = onDone ? <Button onClick={onDone}>닫기</Button> : null;
      break;

    case "needs_connect":
      body = status.hasExistingKey ? (
        <>
          <p className="text-sm">
            이 계정에는 이미 발급된 연결 키가 있지만, 이 컴퓨터에는 그 키가 없습니다. 키는 발급할 때 한 번만
            볼 수 있어서, 이 컴퓨터에서 쓰려면 새 키로 바꿔야 합니다.
          </p>
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            새 키로 바꾸면 <b>기존 키를 쓰던 다른 프로그램은 바로 멈춥니다.</b> 그 프로그램에는 새 키를 다시 넣어야 합니다.
          </p>
          <CheckLine checked={renewChecked} onChange={setRenewChecked} disabled={busy}>
            다른 프로그램이 멈출 수 있다는 것을 확인했습니다.
          </CheckLine>
        </>
      ) : (
        <>
          <p className="text-sm">
            학생·출결 정보를 불러오려면 이 컴퓨터를 모두출첵과 한 번 연결해야 합니다. 버튼을 누르면
            연결 키 발급과 이 컴퓨터 등록이 자동으로 끝납니다.
          </p>
          <div className="space-y-1.5 rounded-lg bg-muted p-3">
            <p className="text-xs font-medium text-muted-foreground">이 프로그램이 할 수 있게 되는 일</p>
            <ScopeList scopes={REQUIRED_SCOPES} />
          </div>
        </>
      );
      action = (
        <Button onClick={() => connect(status.hasExistingKey)} disabled={busy || (status.hasExistingKey && !renewChecked)}>
          {busy && <LoaderCircle className="animate-spin" />}
          {busy ? "연결 중…" : status.hasExistingKey ? "새 키로 다시 연결하기" : "연결하기"}
        </Button>
      );
      break;

    case "ip_blocked":
      body = (
        <>
          <p className="text-sm">
            이 컴퓨터의 인터넷 주소가 바뀌어서, 모두출첵이 안전을 위해 연결을 잠시 막았습니다.
            집이나 학원 인터넷은 주소가 가끔 바뀌니 걱정하지 않으셔도 됩니다.
          </p>
          <p className="text-sm">
            원장님이 쓰시는 컴퓨터가 맞다면 아래 버튼을 눌러 주세요. 새 주소 확인과 등록은 자동으로 됩니다.
          </p>
          {status.clientIp && (
            <p className="text-xs text-muted-foreground">지금 주소 <span className="tabular-nums">{status.clientIp}</span></p>
          )}
        </>
      );
      action = (
        <Button onClick={() => allowIp()} disabled={busy}>
          {busy && <LoaderCircle className="animate-spin" />}
          {busy ? "허용하는 중…" : "이 컴퓨터 허용하기"}
        </Button>
      );
      break;

    case "scope_missing": {
      const plain = status.missing.filter((scope) => !status.consent.includes(scope));
      const allAcknowledged = status.consent.every((scope) => acknowledged.includes(scope));
      body = (
        <>
          <p className="text-sm">이 프로그램의 화면이 쓰는 기능 중 일부가 아직 연결 키에 허용되어 있지 않습니다.</p>
          {plain.length > 0 && (
            <div className="space-y-1.5 rounded-lg bg-muted p-3">
              <p className="text-xs font-medium text-muted-foreground">새로 허용할 일</p>
              <ScopeList scopes={plain} />
            </div>
          )}
          {status.consent.map((scope) => (
            <div key={scope} className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-sm font-medium">{scopeLabel(scope)}</p>
              <p className="text-sm">{SCOPE_CONSENT_WARNINGS[scope] ?? "되돌리기 어려운 변경을 할 수 있는 권한입니다."}</p>
              <CheckLine
                checked={acknowledged.includes(scope)}
                onChange={(checked) => setAcknowledged((current) => checked
                  ? [...current, scope]
                  : current.filter((value) => value !== scope))}
                disabled={busy}
              >
                위 내용을 읽었고, 이 권한을 켜는 데 동의합니다.
              </CheckLine>
            </div>
          ))}
        </>
      );
      action = (
        <Button onClick={() => grantScopes(acknowledged)} disabled={busy || !allAcknowledged}>
          {busy && <LoaderCircle className="animate-spin" />}
          {busy ? "추가하는 중…" : "권한 추가하기"}
        </Button>
      );
      break;
    }

    case "blocked":
    case "unreachable":
      body = <p className="text-sm">{status.message}</p>;
      action = (
        <Button variant="outline" onClick={() => refresh()} disabled={busy}>
          {busy && <LoaderCircle className="animate-spin" />}
          {busy ? "확인 중…" : "다시 확인"}
        </Button>
      );
      break;
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3">{body}</div>
      {error && (
        <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {error.cause}
            {error.resolution ? <span className="block text-xs opacity-80">{error.resolution}</span> : null}
          </span>
        </p>
      )}
      {action && <div className="flex justify-end">{action}</div>}
    </div>
  );
}
