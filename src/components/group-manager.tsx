"use client";

import { useMemo, useState } from "react";
import { Plus, Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupRowItem } from "@/components/group-row-item";
import { OfficialStatusLine } from "@/components/official-status-line";
import { RightSidePanel } from "@/components/right-side-panel";
import { useOfficialRequest } from "@/components/use-official-request";
import type { GroupRow } from "@/lib/official-catalog";

// 그룹이 이 수를 넘으면 검색창을 보여준다.
const SEARCH_THRESHOLD = 5;

/**
 * 그룹관리 버튼 + 우측 패널. 패널 안에서 팝업 없이 그룹 추가·이름 변경·삭제를 한다.
 * 변경이 끝나면 router.refresh()로 스냅샷이 갱신되어 열린 패널에도 바로 반영된다.
 */
export function GroupManagerButton({ groups }: { groups: GroupRow[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Users />그룹관리
        {groups.length > 0 && <Badge variant="secondary" className="tabular-nums">{groups.length}</Badge>}
      </Button>
      {open && (
        <RightSidePanel title="그룹 관리" onClose={() => setOpen(false)}>
          <GroupManager groups={groups} />
        </RightSidePanel>
      )}
    </>
  );
}

function GroupManager({ groups }: { groups: GroupRow[] }) {
  const { state, run, busy, reset } = useOfficialRequest();
  const [name, setName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const sorted = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name, "ko")),
    [groups],
  );
  const trimmedQuery = query.trim().toLowerCase();
  const visible = trimmedQuery
    ? sorted.filter((group) => group.name.toLowerCase().includes(trimmedQuery))
    : sorted;

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) return setFormError("그룹 이름을 입력해 주세요.");
    if (groups.some((group) => group.name === trimmed)) {
      return setFormError("같은 이름의 그룹이 이미 있습니다.");
    }
    const status = await run("groups.create", { body: { name: trimmed } });
    if (status === "EXECUTED") {
      setName("");
      reset();
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={add} className="space-y-2">
        <div className="flex gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="새 그룹 이름 (예: 월수금 5시반)"
            maxLength={100}
            disabled={busy}
            autoFocus
          />
          <Button type="submit" disabled={busy || !name.trim()} className="shrink-0"><Plus />추가</Button>
        </div>
        {formError && <p className="text-sm text-destructive">{formError}</p>}
        <OfficialStatusLine state={state} />
      </form>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Users className="size-5" />
          </div>
          <p className="text-sm font-medium">아직 만든 그룹이 없습니다</p>
          <p className="text-xs text-muted-foreground">위 입력창에서 첫 그룹을 만들어 보세요.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex h-7 items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">총 {groups.length}개 그룹</p>
            {groups.length > SEARCH_THRESHOLD && (
              <div className="relative w-40">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="그룹 검색"
                  className="h-7 pl-7 text-xs"
                  aria-label="그룹 검색"
                />
              </div>
            )}
          </div>
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              &lsquo;{query.trim()}&rsquo; 검색 결과가 없습니다.
            </p>
          ) : (
            <ul className="space-y-1">
              {visible.map((group) => <GroupRowItem key={String(group._id)} group={group} />)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
