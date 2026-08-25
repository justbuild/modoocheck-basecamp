// 페이지 상단에 분류 라벨·제목·설명·우측 액션을 일관되게 그리는 공통 헤더
export function PageHeader({
  kicker,
  title,
  description,
  children,
}: {
  kicker?: string;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {kicker ? <p className="text-sm font-medium text-muted-foreground">{kicker}</p> : null}
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-2 text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex gap-2">{children}</div> : null}
    </header>
  );
}
