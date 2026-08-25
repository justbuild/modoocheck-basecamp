import { SettingsNav } from "@/components/settings-nav";
import { LogoutButton } from "@/components/logout-button";
import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/page-header";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-8">
      <PageHeader kicker="BASECAMP SETTINGS" title="설정" description="AI 도우미 연결과 베이스캠프 상태를 관리합니다." />
      <div className="gap-8 md:grid md:grid-cols-[200px_1fr]">
        <aside className="mb-6 md:sticky md:top-8 md:mb-0 md:self-start">
          <SettingsNav />
          <Separator className="my-3" />
          <LogoutButton />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
