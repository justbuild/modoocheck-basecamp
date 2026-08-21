// 운영 서버 재시작 스크립트
// 하는 일: 1) production 빌드 → 2) 이전에 restart로 띄운 서버 종료 → 3) 새 서버를 백그라운드 실행
// 포트는 Next.js 기본 규칙을 그대로 따른다 (기본 3000, PORT 환경변수로 변경).
// 사용법: npm run restart  (소스코드를 변경했으면 이 명령으로 재시작한다)
import { execFileSync, spawn } from "node:child_process";
import { openSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logFile = path.join(root, "server.log");
const pidFile = path.join(root, ".server.pid"); // 마지막으로 띄운 서버 pid 기록 (git 제외)

// 1. production 빌드 (실패하면 기존 서버를 건드리지 않고 여기서 중단)
execFileSync("npx", ["next", "build"], { cwd: root, stdio: "inherit" });

// 2. 이전에 이 스크립트로 띄운 서버 종료 (.server.pid 기록 기준, 다른 프로세스는 건드리지 않음)
let previousPid = null;
try {
  previousPid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10) || null;
} catch {
  // 첫 실행이면 기록이 없다
}
if (previousPid) {
  try {
    // detached로 띄웠으므로 프로세스 그룹 전체(-pid)에 종료 신호를 보낸다
    process.kill(-previousPid, "SIGTERM");
    console.log(`기존 서버(pid ${previousPid})를 종료했습니다.`);
  } catch {
    try {
      process.kill(previousPid, "SIGTERM");
      console.log(`기존 서버(pid ${previousPid})를 종료했습니다.`);
    } catch {
      // 이미 종료됨
    }
  }
  // 종료가 반영될 때까지 잠시 대기
  await new Promise((resolve) => setTimeout(resolve, 1500));
}

// 3. 운영 서버를 백그라운드로 실행 (로그는 server.log에 기록)
const out = openSync(logFile, "a");
const child = spawn("npx", ["next", "start"], {
  cwd: root,
  detached: true,
  stdio: ["ignore", out, out],
});
child.unref();
writeFileSync(pidFile, `${child.pid}\n`);

const port = process.env.PORT || "3000";

// 기동 직후 죽었으면(대개 포트 충돌) 바로 알려준다
await new Promise((resolve) => setTimeout(resolve, 1500));
try {
  process.kill(child.pid, 0);
  console.log(`운영 서버를 시작했습니다: http://localhost:${port} (pid ${child.pid})`);
  console.log(`서버 로그: ${logFile}`);
} catch {
  console.error(`서버가 바로 종료되었습니다. ${logFile} 를 확인하세요.`);
  console.error(`포트 ${port} 충돌이라면 PORT=다른포트 npm run restart 로 다시 실행합니다.`);
  process.exitCode = 1;
}
