"use client";

import { useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OfficialStatusLine } from "@/components/official-status-line";
import { useOfficialRequest } from "@/components/use-official-request";
import type { GroupRow } from "@/lib/official-catalog";

type Mode = "idle" | "rename" | "delete";

/**
 * 그룹 목록의 한 행. 이름 변경·삭제를 팝업 없이 행 안에서 바로 처리한다.
 * 원장 본인의 조작이므로 승인 절차 없이 즉시 실행된다.
 */
export function GroupRowItem({ group }: { group: GroupRow }) {
  const groupId = String(group._id);
  const name = group.name;
  const { state, run, busy, reset } = useOfficialRequest();
  const [mode, setMode] = useState<Mode>("idle");
  const [nextName, setNextName] = useState(name);

  const trimmed = nextName.trim();
  const canSubmit = trimmed.length > 0 && trimmed !== name && !busy;

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    const status = await run("groups.update", { params: { groupId }, body: { name: trimmed } });
    if (status === "EXECUTED") setMode("idle");
  }

  async function remove() {
    const status = await run("groups.delete", { params: { groupId } });
    if (status === "EXECUTED") setMode("idle");
  }

  function close() {
    setMode("idle");
    setNextName(name);
    reset();
  }

  if (mode === "delete") {
    return (
      <li className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
        <p className="text-sm font-medium">&lsquo;{name}&rsquo; 그룹을 삭제할까요?</p>
        <p className="mt-1 text-xs text-muted-foreground">
          그룹이 삭제되고, 학생과 그룹의 연결도 함께 정리됩니다.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={close} disabled={busy}>취소</Button>
          <Button variant="destructive" size="sm" onClick={remove} disabled={busy}>
            {busy ? "삭제 중…" : "삭제"}
          </Button>
        </div>
        <div className="mt-2"><OfficialStatusLine state={state} /></div>
      </li>
    );
  }

  return (
    <li className="group rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/60">
      {mode === "rename" ? (
        <form onSubmit={rename} className="flex items-center gap-2">
          <Input
            value={nextName}
            onChange={(event) => setNextName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") close();
            }}
            maxLength={100}
            autoFocus
            className="h-8"
            disabled={busy}
            aria-label="새 그룹 이름"
          />
          <Button type="submit" size="icon-sm" disabled={!canSubmit} aria-label="이름 변경 저장"><Check /></Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={close} disabled={busy} aria-label="이름 변경 취소"><X /></Button>
        </form>
      ) : (
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{name}</p>
          {group.studentCount !== undefined && (
            <Badge variant="secondary" className="shrink-0 tabular-nums">학생 {group.studentCount}명</Badge>
          )}
          <div className="flex shrink-0 gap-1 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setMode("rename")}
              aria-label={`${name} 이름 변경`}
              className="text-muted-foreground hover:text-foreground"
            ><Pencil /></Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setMode("delete")}
              aria-label={`${name} 삭제`}
              className="text-muted-foreground hover:text-destructive"
            ><Trash2 /></Button>
          </div>
        </div>
      )}
      {mode === "rename" && state.phase !== "idle" && (
        <div className="mt-2"><OfficialStatusLine state={state} /></div>
      )}
    </li>
  );
}
