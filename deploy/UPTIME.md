# 외부 Uptime 모니터링 · 장애 알림

> 출시 감사 지적 12번("장애가 나도 모른다")의 최소선. 외부 모니터가 프로덕션 가용성을 감시하고,
> 실패 시 알림 채널로 즉시 통지한다. 서버 내부 관측(request ID·메트릭)은 별도 후속.

## 모니터 구성 (5종)

| # | 이름 | URL | 방식 | 주기 | 성공 조건 |
|---|------|-----|------|------|-----------|
| 1 | BE Health | `https://api.duings.com/actuator/health` | HTTP GET + 키워드 | 1~3분 | 200 + 본문에 `"UP"` |
| 2 | BE API 실질 | `https://api.duings.com/api/v1/clubs?size=1` | HTTP GET + 키워드 | 3분 | 200 + 본문에 `"ok":true` |
| 3 | FE | `https://duings.com/` | HTTP GET | 3분 | 200 |
| 4 | BE Liveness | `https://api.duings.com/actuator/health/liveness` | HTTP GET + 키워드 | 3분 | 200 + 본문에 `"UP"` |
| 5 | FE 인증 가드 | `https://duings.com/me` | HTTP GET, **리다이렉트 미추적** | 15분 | **307** |

> ⚠️ **5번은 아직 생성되지 않았다.** 1~4번은 운영 중이고 5번만 문서 선반영이다 —
> Better Stack 콘솔에서 아래 세팅 순서대로 직접 만들어야 실제로 감시가 시작된다.

- **1번**(aggregate)은 프로세스+DB 를, **2번**은 Caddy→앱→DB 실쿼리 경로 전체를, **3번**은 Vercel 서빙을,
  **4번**(liveness)은 DB 를 제외한 프로세스 생존만 본다(감사 13번 — liveness/readiness 분리는 백엔드에 구현·운영 중).
- **5번**은 미들웨어 인증 가드가 살아있는지만 본다. 1~4번은 전부 공개 경로라 보호 경로 장애를 잡지 못한다.
  "미인증 `/me` 는 반드시 307" 이 불변식이라, 200 이면 `/me` 의 가드가 사라진 것이고 500 이면
  `AUTH_HINT_SECRET` 미주입이다. 미들웨어에는 Sentry 계측이 없으므로(Active CPU 절감,
  `frontend/apps/web/instrumentation.ts` 주석 참조) 이 모니터가 유일한 자동 감지 수단이다.
  단 **`/me` 한 경로만 친다** — `/manage`·`/admin`·`/apply` 만 matcher 에서 빠지는 회귀는 못 잡는다.
- **5번 주기를 15분으로 둔 이유**: 보호 경로 요청은 CDN 캐시 이전에 미들웨어를 깨우므로 모니터 자체가
  Active CPU 를 쓴다. 3분 주기면 480건/일로 실사용 미들웨어 호출(2026-08-10 실측 444건/일)을 두 배로
  만들어, 이 모니터를 부른 최적화를 스스로 상쇄한다. 15분이면 96건/일이다. 대신 아래 "2회 연속 실패"
  규칙과 겹쳐 통지까지 **최대 ~30분**이 걸린다 — 배포 사고 감지용으로는 그 정도로 충분하다고 봤다.
- **1차 분류표**: ①1번 Down + 4번 Up → **DB 장애**(Supabase 확인) ②1·4번 동시 Down → 프로세스/VM/Caddy 장애
  ③2번만 Down → 앱 내부(쿼리·직렬화) ④3번만 Down → Vercel ⑤5번만 Down → 프론트 배포(가드·환경변수).
- 기준 응답시간(2026-07-24 실측): health ~1.2s, clubs API ~1.2s, FE ~0.5s.

## 알림 정책

- **다운 판정**: 2회 연속 실패 시 알림(순간 플랩 방지). 복구 시 회복 알림 필수.
- **지연 경보**(지원 시): 응답 5s 초과가 3회 연속이면 저심각 알림.
- **채널**: 이메일(기본) + **Slack(연결 완료, 테스트 수신 확인)**. 모니터 1·2번(백엔드)은 즉시 알림, 3·4·5번도 즉시.
  (Better Stack 무료 티어는 Discord 네이티브·outgoing webhook 미제공 — Slack 연동 사용, 2026-07-24 구성)
- SSL 만료 감시(제공 시 활성): api.duings.com, duings.com — 만료 14일 전 알림.
- **앱 운영 이벤트(회원가입·동아리·회비·시설·관리자 조치)와 배포 결과**도 같은 Slack 채널로 온다 — 백엔드 `global/monitoring/` + `deploy-backend.yml` 알림 스텝, 설정·카탈로그·검증 절차는 [`MONITORING.md`](./MONITORING.md).

## 서비스 선택

**추천: Better Stack (Uptime)** — 무료 티어로 모니터 10개·30초~3분 주기·이메일/Slack/Discord 알림·상태 페이지 제공.
대안: UptimeRobot — 무료 50개·5분 주기(주기가 김), 구성 단순.

### Better Stack 세팅 순서 (약 10분)

1. https://betterstack.com 가입 → Uptime → Monitors → Create monitor.
2. 위 표의 모니터를 각각 생성 — "Expected content" 에 키워드(`"UP"` / `"ok":true`) 입력, 주기 3분(1번은 1분 권장), "Confirmation period" 2 체크.
3. **5번은 모니터 타입부터 다르다.** 1~4번이 쓰는 기본 타입(2XX 면 정상 = UI 의 "URL becomes unavailable")
   으로 두면 안 된다. 307 은 2XX 가 아니라 정상인데도 계속 장애로 뜨고, 상태코드 지정도 무시된다
   (Better Stack 문서: 상태코드 배열은 타입이 `expected_status_code` 일 때만 반영).
   - 모니터 타입: **정상으로 볼 상태코드를 직접 지정하는 타입**(API `monitor_type: expected_status_code`)
   - 정상 상태코드: **`307`** (API `expected_status_codes: [307]`)
   - **"Follow redirects" 끄기** (API `follow_redirects: false`) — 켜두면 `/me` 가 307 로 `/login` 에
     보내고 거기서 200 이 나오는데, **가드가 사라져 `/me` 가 그냥 200 을 줘도 똑같이 200 이라** 구분이 안 된다.
   - **"리다이렉트 시 쿠키 유지" 끄기** (API `remember_cookies: false`) — 기본이 켜짐이고, 3xx 를 기대값으로
     두면 Better Stack 이 조합 자체를 거부한다(422 `Cannot keep cookies when redirecting when expecting a
     3xx status code`). 리다이렉트를 안 따라가니 어차피 쓸모없는 옵션이다.
   - 주기 15분(API `check_frequency: 900`)
   - 요약: 정상 = `/me` 가 **자기 자신이 307 을 반환**. 200(가드 소실)·500(시크릿 미주입) 둘 다 장애.

   UI 라벨은 버전에 따라 다르니, 애매하면 API 로 만드는 게 확실하다
   (토큰: Better Stack → Settings → API tokens):

   ```bash
   curl -X POST https://uptime.betterstack.com/api/v2/monitors \
     -H "Authorization: Bearer $BETTERSTACK_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "pronounceable_name": "FE 인증 가드",
       "url": "https://duings.com/me",
       "monitor_type": "expected_status_code",
       "expected_status_codes": [307],
       "follow_redirects": false,
       "remember_cookies": false,
       "check_frequency": 900,
       "email": true
     }'
   ```
4. Integrations → Discord(또는 Slack) 연결 → 알림 정책에 채널 추가(이메일은 기본 on).
5. (선택) Status page 생성 후 모니터 연결 — 팀 공유용.
6. 테스트: 모니터 하나를 Pause→Resume 하거나, "Send test alert" 로 채널 수신 확인.
7. 5번 생성 직후 동작 확인: `curl -s -o /dev/null -w '%{http_code}' https://duings.com/me` → `307`.
   - 307 인데 모니터가 **Down** → 트리거 타입을 안 바꾼 것(기본 2XX 기준이라 307 을 장애로 본다).
   - 307 인데 무슨 짓을 해도 **Up** → follow redirects 가 켜져 있다(`/login` 200 을 보고 있다).

### UptimeRobot 세팅 순서

1. https://uptimerobot.com 가입 → Add New Monitor(HTTP(s)) — Keyword 타입으로 `"UP"`/`"ok":true` 지정.
2. Alert Contacts 에 이메일 + Discord/Slack webhook 추가, 각 모니터에 연결.

> API 키를 공유해 주면 모니터 생성을 자동화할 수 있다(Better Stack·UptimeRobot 모두 REST API 제공).

## 장애 대응 런북 (알림 수신 시)

1. **재현 확인**: `curl -s https://api.duings.com/actuator/health` — 로컬에서도 실패하면 진짜 장애, 성공하면 모니터측 일시 문제(회복 알림 대기).
2. **1차 분류**:
   - 1·2번 동시 다운 → VM/Caddy/네트워크: Lightsail 콘솔에서 인스턴스 상태 확인 → SSH → `cd /home/ubuntu/duing` 뒤 `docker compose ps` / `docker compose logs --tail 100 caddy backend`. 배포 잡이 실패로 끝났거나(잡 로그의 끝 줄로 가르는 안내는 그 절 첫머리), caddy 가 Up 이 아니거나(배포와 무관해도 — 되돌릴지는 그 절에서 로그로 가른다), HTTP/2 만 문제면 아래 [Caddy 롤백 (증상별)](#caddy-롤백-증상별).
   - 2번만 다운(1번 UP) → 앱/DB 쿼리 경로: backend 로그와 Sentry(backend 프로젝트) 확인, Supabase 대시보드 상태 확인.
   - 서버 부하·연결 수가 치솟거나 여러 IP 의 429 가 쏟아진다 → 공격·트래픽 폭증 의심: [`EDGE-EMERGENCY.md`](./EDGE-EMERGENCY.md) 로 Cloudflare 비상 모드 전환.
   - 3번만 다운 → Vercel 상태(https://www.vercel-status.com) 및 배포 히스토리 확인. 사이트 전체가 Vercel 오류 화면의 `503 DEPLOYMENT_PAUSED` 면 Vercel 이 운영 배포를 멈춘 것이다(Hobby 는 사용량을 넘기면 팀이 멈출 수 있다) — 배포 문제가 아니라 되돌려도 낫지 않으니 Instant Rollback 을 누르지 않고 바로 아래 '일시정지' 항목을 따른다. `402 DEPLOYMENT_DISABLED`·`403 DEPLOYMENT_BLOCKED` 도 Vercel 문서가 사용량·계정 한도·약관을 원인으로 드니, 되돌리기 전에 같은 항목으로 메일과 Usage 부터 본다. 그 밖에는 필요 시 Vercel 대시보드에서 직전 배포로 Instant Rollback(대화 상자에서 대상 배포를 확인하고 누른다). 직전 운영 배포는 대개 직전 릴리스의 빌드라 그 사이에 들어간 보안 수정까지 함께 빠진다 — 사이트 전체가 다운됐을 때와 `deploy/README.md` 의 '내 동아리 일정·모집 마감 기록 — 롤백 때'·'동아리 등록 신청 — 롤백 때' 절이 시킬 때만 쓴다(그 절이 시켜 되돌렸으면 다시 앞으로 내는 것도 그 절을 따른다). 프론트를 #1855(지원서 답변 300자) 이전 배포로 되돌렸으면 백엔드도 바로 이어서 직전 릴리스 이미지로 되돌린다 — 프론트만 되돌린 상태로 두지 않는다. 다시 앞으로 낼 때도 백엔드를 먼저 올린 뒤 Promote 한다(`deploy/README.md` 의 '지원서 답변 300자 — 롤백 때' 절). 화면 문제는 `deploy/README.md` 의 '운영 중단 동아리 미결 정리' 절처럼 되돌림 PR 로 고친다.
     - 일시정지: 사유부터 가른다 — Vercel 이 보낸 메일과 Usage(넘긴 항목)를 본다.
       - 프로젝트 개요나 Settings → General 에 Resume Project 가 보이면 먼저 눌러 본다(확인 창 없이 바로 적용된다 — 서비스는 몇 분 안에 돌아온다). 문서상 직접 멈췄거나 지출 한도로 멈춘 프로젝트용이라, Hobby 사용량 초과에도 듣는지는 문서에 없다.
       - 사용량 초과가 아니다(약관 위반 등) → 메일의 안내를 따른다.
       - Hobby 사용량 초과다 → 팀 전체가 멈춘 것이다(기존·새 배포 모두). 대기 기간(대개 30일)이 지나도 저절로 풀리지 않는다. Vercel 문서가 드는 길은 둘이다 — 지원 문의, Pro 팀으로 옮기기(유료라 결정이 필요하다).
     - 사이트가 다운돼 되돌렸으면 복구한 뒤 되돌림 PR 로 다시 앞으로 낸다. Instant Rollback 뒤에는 운영 도메인 자동 할당이 꺼져 main 에 push 해도 프론트 새 배포가 운영 도메인에 붙지 않는다 — 되돌림 PR 을 main 까지 내고 그 push 로 생긴 배포의 빌드가 끝나면(Ready), Vercel 프로젝트 개요의 운영 배포 칸 Manage 에서 그 배포를 직접 Promote 한다(자동 할당도 그때 다시 켜진다). 백엔드도 함께 되돌렸으면 Promote 전에 백엔드를 먼저 다시 올린다 — 프론트만 바꾼 되돌림 PR 은 Deploy Backend 를 돌리지 않는다(`deploy/README.md` 의 '지원서 답변 300자 — 롤백 때' 절). 되돌려도 낫지 않았으면 원인이 이번 배포가 아니니 기다리지 않고 되돌리기 전 운영 배포를 같은 Manage 에서 바로 Promote 한다. 환경변수가 원인이었으면 되돌림 PR 대신 값을 고치고 되돌리기 전 운영 배포를 재배포(Redeploy)한 다음, 새로 생긴 배포의 빌드가 끝나면 그 배포를 같은 곳에서 Promote 한다. 되돌린 상태에서는 운영 배포 칸에 Manage 가 보인다 — Promote 한 뒤 사라졌는지 확인한다.
3. **복구 시도(백엔드)**: `docker compose restart backend` → 헬스 재확인. 컨테이너 자체가 기동 불가면 직전 이미지로 롤백 — `deploy/README.md` 의 롤백 절차(서버 `.env` 의 `BACKEND_IMAGE` 를 직전 태그로 되돌리고 `docker compose up -d`) 또는 GitHub Actions Deploy Backend 워크플로의 직전 성공 실행 re-run → 헬스 재확인.
   - **동아리 등록 신청이 없는 이미지(2026-12-14 릴리스 `fb9b01a23` 과 그 이전)로 되돌리면** `deploy/README.md` 의 '동아리 등록 신청 — 롤백 때'·'지원 결과 알림 — 롤백 때' 절을 함께 따른다 — 프론트를 먼저 되돌리고, 백엔드를 되돌린 직후 운영 DB 에서 등록 신청 알림과 지원 결과 알림을 지운다. 지우지 않으면 그 알림을 받은 총동연·신청자·지원자의 알림 목록이 오류가 난다(헬스는 정상으로 보인다).
   - 단, **비상 모드(Cloudflare 프록시 ON) 중에는 re-run 으로 롤백하지 않는다** — re-run 은 그 커밋의 Caddyfile 을 다시 올려 서버에 복원한 신뢰 블록을 지울 수 있다. 서버 `.env` 의 `BACKEND_IMAGE` 만 되돌린다([`EDGE-EMERGENCY.md`](./EDGE-EMERGENCY.md) 1-1) → 헬스 재확인.
   - **re-run 은 그 실행 커밋의 `docker-compose.yml`·`Caddyfile` 로 서버를 덮는다(Caddy 버전·프로토콜도 그 커밋으로 돌아간다).** 누르기 전에 실행의 커밋을 세 경우로 가른다(로컬 저장소에서, `git fetch origin` 뒤):

     ```bash
     SHA="$(gh run view <실행 ID> --json headSha -q .headSha)"
     git show "${SHA:?실행 커밋을 못 읽었다}:deploy/Caddyfile" | grep -cxF $'\tservers :443 {'    # 1 → ①
     git show "${SHA:?실행 커밋을 못 읽었다}:deploy/Caddyfile" | grep -cxF $'\t\tprotocols h1'     # 위가 0 일 때: 1 → ②, 0 → ③
     ```

     오류가 나면(`SHA` 가 비었다 — `gh run view` 실패·`<실행 ID>` 를 안 바꿈 — 또는 fetch 전 커밋) grep 은 0 을 찍는다. 그 0 으로 가르지 말고 오류부터 푼다.

     - ① **Caddy 2.11.9 전환 이후 커밋**: 그 커밋의 파일로 서버를 덮는다. 서버가 저장소와 같으면 바뀌는 것이 없지만, 아래 [Caddy 롤백 (증상별)](#caddy-롤백-증상별) 로 서버를 손댄 상태(HTTP/2 만 내림·`.bak` 복원·손으로 내림)면 re-run 하지 않는다 — 그 커밋의 버전·프로토콜(지금은 2.11.9·:443 `h1 h2`)로 되돌아가고 `.bak` 도 덮인다. 예외는 그 절이 re-run 해도 된다고 하는 두 경우다 — 배포 잡이 스스로 되돌린 뒤(그 절 끝 줄 가르기의 3번)와, 그 절의 '상태를 모를 때' 를 끝까지 따른 뒤에는 실패한 그 실행을 re-run 해도 된다.
     - ② **#1563 ~ 2.11.9 전환 사이 커밋**(2.11.9 전환 릴리스 직후의 '직전 성공 실행'이 여기 든다): re-run 하면 서버가 2.11.4 + `protocols h1` 로 돌아간다. 취약한 조합은 아니지만 Go 보안 수정과 HTTP/2 를 경보 없이 잃고 caddy 가 다시 만들어진다(수 초 끊김). 백엔드만 되돌리려면 위 `BACKEND_IMAGE` 절차를 먼저 쓴다. re-run 했다면 `docker compose exec -T caddy caddy version` 과 바깥에서 `curl -sS -o /dev/null -w '%{http_version}\n' --http2 https://api.duings.com/actuator/health`(`1.1` 이면 HTTP/2 를 잃은 상태)로 다시 확인한다. 2.11.8 미만으로 **내리는** 배포라 프로토콜도 되읽는다 — 헬스 통과 뒤 reload 가 실패하면 스크립트가 `Caddyfile.bak`(내리기 전의 새 형태)을 되돌려, 잡이 녹색이어도 2.11.4 + :443 HTTP/2 로 뜬 채 끝날 수 있다. `docker compose exec -T caddy curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'` 에 `h2` 가 보이면 아래 [Caddy 롤백 (증상별)](#caddy-롤백-증상별) 의 '손으로 내릴 때' 로 간다 — 태그가 이미 2.11.4 라 그 절의 `docker compose up -d --no-deps caddy` 는 caddy 를 다시 만들지 않는다. 되읽기에 `h2` 가 남으면 그 절 끝 문단처럼 reload 로 반영한다.
     - ③ **#1563 이전 커밋**: re-run 하지 않는다 — 그 커밋의 Caddyfile(`protocols h1 h2`, :80 사이트 없음)이 2.11.4 에서 :443 HTTP/2 와 :80 평문 HTTP/2 를 경보 없이 되살린다(#1397 이전 커밋은 떠다니는 태그다). 서버 `.env` 의 `BACKEND_IMAGE` 만 되돌린다 → 헬스 재확인.
4. **DB 의심 시**: Supabase 대시보드 → Database health. 복구 불가 수준이면 [`DB-RESTORE.md`](./DB-RESTORE.md) 백업/복원 런북(R2 일일 백업, 04:15 KST) 절차로 이관.
5. **사후**: Sentry 이슈 링크와 함께 타임라인 기록(감지→분류→복구), 원인이 배포였다면 해당 커밋 명시.

## 배포 직후 확인

Deploy Backend 는 헬스 게이트와 `caddy reload` 를 통과한 뒤 아래를 자동으로 본다(2026-12-03 Caddy 2.11.9 전환 릴리스에서 손으로 본 목록과 같다). 그 전에는 헬스 게이트 뒤에 caddy 가 죽거나 HTTP/2 가 꺼져도 잡이 녹색으로 끝났다.

- 서버 안('Deploy over SSH' 단계 끝): caddy 가 running 인지, backend 가 running·healthy 인지, 떠 있는 caddy 의 `caddy version` 이 서버 `docker-compose.yml` 의 caddy 태그와 같은지, 배포 중에 caddy 가 다시 시작되지 않았는지(재시작 횟수가 배포 전과 같은지 — 컨테이너가 다시 만들어졌으면 0), 떠 있는 caddy 의 protocols(admin API 되읽기)가 디스크 Caddyfile 을 어댑트한 결과와 같은지(지금 저장소는 :443 `["h1","h2"]`·:80 `["h1"]`), 배포 시작 뒤 caddy 로그에 로그 수준 `panic`·`fatal` 줄이나 Go 런타임의 `panic: …`·`fatal error: …` 줄이 없는지(요청 주소·헤더에 든 낱말은 세지 않는다).
- 바깥('Post-deploy check from outside' 단계, GitHub 러너에서 30초까지 다시 본다): `https://api.duings.com/actuator/health` 가 HTTP/2 로 200(`2 200` — 저장소 Caddyfile 의 :443 에 `h2` 가 없으면 `1.1 200`), `http://api.duings.com/actuator/health` 가 `308`.

어긋나면 **되돌리지 않는다** — 배포는 끝났고, 무엇을 되돌릴지는 아래에서 가른다. 어긋난 항목마다 `::error::` 한 줄을 찍고 `이미지 배포는 성공, 배포 뒤 확인 실패 — 되돌리지 않음·수동 확인 필요: …` 로 잡을 실패로 끝낸다(Slack `FAILURE`). 서버 안 확인이 실패하면 바깥 확인 단계는 돌지 않는다. 이 실행은 re-run 하지 않는다 — 새 파일이 서버에 남은 채 끝났으므로 re-run 하면 `.bak`(배포 전 파일)이 지금 파일로 덮인다(아래 [Caddy 롤백 (증상별)](#caddy-롤백-증상별) 의 re-run 주의와 같다).

**비상 모드(Cloudflare 프록시 ON, [`EDGE-EMERGENCY.md`](./EDGE-EMERGENCY.md))** 에서는 러너가 Cloudflare 엣지에 붙어 HTTP 버전은 엣지가 정하고, :80 은 엣지 설정에 따라 301 일 수 있고, 엣지 WAF 가 러너(해외 IP)를 막을 수도 있다. 그래서 응답에 `cf-ray` 헤더가 있으면 바깥 확인을 판정하지 않고 `배포 뒤 확인(바깥) 건너뜀 — Cloudflare 프록시 경유(비상 모드)라 엣지 응답입니다: …` 경고만 남긴다 — 그때는 아래 바깥 명령을 한국 회선에서 손으로 돌려 200 만 본다. 비상 모드가 아닌데 이 경고가 나오면 `api` 레코드의 프록시가 켜져 있는 것이다 — Cloudflare DNS 를 확인한다. 서버 안 확인은 비상 모드에서도 그대로 판정한다(신뢰 블록은 protocols 를 바꾸지 않는다).

실패 문구별(앞의 `배포 뒤 확인 실패 — ` 다음 부분). 서버 안 문구가 여럿이면 위에서부터 처음 맞는 하나부터 푼다.

- `caddy 가 running 이 아닙니다: …` — caddy 가 죽었거나 재시작을 되풀이한다(`restarting`). [Caddy 롤백 (증상별)](#caddy-롤백-증상별) 의 'caddy 가 뜨지 않는다'.
- `backend 가 running·healthy 가 아닙니다: …` — 헬스 게이트 직후 backend 가 내려갔다. 위 장애 대응 런북 3번.
- `caddy 버전이 docker-compose.yml 과 다릅니다: …` — 디스크의 compose 와 떠 있는 caddy 가 다른 벌이다(배포가 caddy 를 다시 만들지 못했다). reload 하지 않는다. [Caddy 롤백 (증상별)](#caddy-롤백-증상별) '상태를 모를 때' 의 되돌리기 3단계 블록(짝 확인)이 `금지 짝 아님` 이면 `docker compose up -d --no-deps caddy` 로 caddy 를 디스크에 맞추고 아래 서버 안 명령을 다시 본다. 뜨지 않으면 'caddy 가 뜨지 않는다'.
- `caddy 가 배포 중에 다시 시작됐습니다: …` — 지금은 떠 있지만 배포 중에 한 번 이상 죽었다. 아래 로그 명령으로 원인을 본다(`docker inspect -f '{{.State.OOMKilled}}' "$(docker compose ps -a -q caddy)"` 가 `true` 면 메모리 상한). HTTP/2 경로의 panic 이면 'HTTP/2 만 문제다', 설정·버전 탓인 기동 오류면 'caddy 가 뜨지 않는다'.
- `caddy 메모리의 protocols 가 디스크 Caddyfile 과 다릅니다: …` — reload 가 성공했다고 했는데 떠 있는 설정이 디스크와 다르다(컨테이너가 옛 inode 를 보는 경우 등). 버전 문구가 함께 있으면 그쪽을 먼저 푼다. 아니면 'HTTP/2 만 문제다' 의 되읽기처럼 `docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile` 뒤 다시 보고, 그래도 다르면 `docker compose up -d --no-deps --force-recreate caddy`(수 초 끊김) 뒤 다시 본다.
- `caddy 로그에 panic·fatal 이 있습니다: …` — 그 줄을 본다. HTTP/2 경로면 'HTTP/2 만 문제다', 그 밖이면 저장소에 이슈를 연다(caddy 가 떠 있고 다른 항목이 통과했으면 급하지 않다).
- `(바깥) — https://api.duings.com/actuator/health 가 '2 200'(HTTP 버전·상태)가 아닙니다: …` — `1.1 200` 이면 바깥에서 HTTP/2 가 안 된다. 서버 안 확인은 디스크와 메모리가 같다고 했으니 서버 디스크의 Caddyfile 이 저장소와 다르다 — 'Deploy over SSH' 로그에 `caddy reload 실패 — 직전 Caddyfile(.bak)로 복원 후 재적용` 경고가 있으면 새 Caddyfile 이 reload 되지 못하고 `.bak` 으로 돌아간 것이다(`docker compose logs --tail 100 caddy` 로 이유를 보고 저장소를 고친다). `0 000`·5xx 면 바깥에서 닿지 않는다 — 아래 바깥 명령으로 다시 보고, 그래도 같으면 위 장애 대응 런북 2번(1·2번 동시 다운).
- `(바깥) — http://api.duings.com/actuator/health 가 308 이 아닙니다: …` — `000` 이면 80 이 막혔다(Lightsail 방화벽 — 비상 모드를 되돌릴 때 80 을 다시 열지 않은 경우 등). 그 밖이면 아래 서버 안 명령의 protocols 되읽기와 `docker compose logs --tail 100 caddy` 를 본다.

손으로 다시 볼 명령 — 서버에서(읽기만 한다). admin API 되읽기는 배포 뒤 확인과 같은 `wget` 으로 적었다 — `wget` 은 `localhost` 대신 `127.0.0.1` 이어야 한다(아래 'Caddy 롤백 (증상별)' 절의 `curl -s localhost:2019…` 도 그대로 된다).

```bash
cd /home/ubuntu/duing
docker compose ps caddy backend                                  # 둘 다 Up, backend 는 (healthy)
docker compose exec -T caddy caddy version; grep -E '^ *image: caddy' docker-compose.yml    # 같은 버전
docker inspect -f '{{.RestartCount}}' "$(docker compose ps -a -q caddy)"                 # 배포 전과 같다(다시 만들어졌으면 0)
docker compose exec -T caddy wget -qO- http://127.0.0.1:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'    # 메모리 — :443 ["h1","h2"]·:80 ["h1"]
docker compose exec -T caddy caddy adapt --config /etc/caddy/Caddyfile --adapter caddyfile 2>/dev/null | grep -o '"protocols":\[[^]]*\]'    # 디스크 — 바로 위와 같다
docker compose logs --no-color --since 30m caddy | grep -E '"level":"(panic|fatal)"|^[^|]*\| (panic|fatal error): '   # 아무것도 안 나와야 한다(배포 뒤 확인과 같은 식)
```

바깥에서(로컬 PC):

```bash
curl -sS -o /dev/null -w '%{http_version} %{http_code}\n' --http2 https://api.duings.com/actuator/health    # 2 200
curl -sS -o /dev/null -w '%{http_code}\n' http://api.duings.com/actuator/health                            # 308
```

## Caddy 롤백 (증상별)

배포 워크플로는 새 백엔드 이미지를 설정 파일 교체 전에 받는다(`docker pull` 이 실패하면 교체 전에 멈춘다). 설정 파일을 교체한 뒤 헬스 게이트를 통과하기 전에 끝나면 종료 트랩이 두 설정 파일(Caddyfile 먼저)과 `.env` 의 `BACKEND_IMAGE` 를 배포 전 값으로 되돌리고, 확인한 뒤 `docker compose up -d` 를 다시 한다. 명령이 실패했을 때도, 출력이 끊겼을 때도(SSH 끊김·명령 제한 시간·잡 취소) 그렇다 — 출력이 끊기면 되돌린 기록(`배포가 끝나지 않았습니다 — …` 이후 줄)은 로그에 남지 않는다. 같은 커밋 re-run 이어도 파일은 되돌린다. 전환 배포에서 되돌렸으면 caddy 도 2.11.4 + 옛 Caddyfile 로 돌아가 있다. 되돌리지 않는 것은 헬스 게이트를 통과한 뒤의 실패·끊김(아래 `caddy reload` 실패 등 — 배포는 끝났다)과 최초 배포(`.bak` 이 없다)다. 되돌리지 못하는 것은 강제 종료(`kill -9`·서버 중단)와 되돌리기 자체의 실패(`되돌리기 실패 — …`·`되돌린 설정으로 컨테이너를 다시 띄우지 못했습니다 — …`)다.

Caddy 이미지 태그가 바뀐 배포에서 새 caddy 가 시작된 뒤 죽으면, 배포 잡의 `caddy reload` 가 실패하고(멈춘 컨테이너에는 `docker compose exec` 가 닿지 않는다) 잡은 `Caddyfile.bak` 만 되돌린 뒤 두 번째 reload 도 실패해 `이미지 배포는 성공, Caddy 설정 반영 실패` 로 끝난다. 그때 서버는 **새 compose(2.11.9) + 옛 Caddyfile** 이고, `.bak` 두 개는 배포 전 파일이다. caddy 는 `restart: unless-stopped` 라 그 조합으로 혼자 다시 떠 있을 수도, 계속 죽어 있을 수도 있다(평소의 '실패한 reload 는 돌던 설정을 유지한다'는 컨테이너가 살아 있을 때 이야기다). `docker compose up -d` 자체가 실패하면 잡은 `docker compose up 실패 — 직전 이미지로 롤백: …` 을 찍고 위 종료 트랩으로 되돌린다.

실패한 잡이 서버를 어떤 상태로 두었는지는 실행 화면과 'Deploy over SSH' 단계 로그의 끝 줄로 가른다. 그 단계의 로그 머리에는 스크립트 본문이 그대로 찍혀, 문구로 검색하면 `echo "…"` 줄이 늘 걸린다 — 아래 문구는 `echo "…"` 꼴이 아닌 **출력 줄**(로그의 끝 쪽)에서 본다. 아래 문구는 워크플로가 찍는 그대로다.

- **잡이 취소됐거나(Slack 의 `CANCELLED`), 'Deploy over SSH' 단계가 SSH 오류·명령 제한 시간으로 끝났으면(아래 문구가 끝 쪽에 있어도 — 트랩이 그 줄을 찍은 뒤 출력 없이 컨테이너를 다시 띄우는 중에 끊겼을 수 있다), 또는 스크립트의 끝 줄(`배포 완료: …` 이나 아래 문구) 없이 오류로 끝났으면 로그의 줄과 무관하게 아래 '상태를 모를 때' 로 간다.** 출력이 끊긴 잡은 스크립트가 되돌렸는지 로그로 알 수 없다.
  단, 'Deploy over SSH' 가 `배포 완료: …` 로 끝나 성공한 뒤 'Post-deploy check from outside' 단계에서 취소됐으면 서버 상태는 확정이다(새 이미지가 떠 있다) — '상태를 모를 때' 대신 위 '배포 직후 확인' 의 바깥 명령으로 다시 본다.

그 밖에는 위에서부터 처음 맞는 하나를 따른다.

1. **'Deploy over SSH' 단계가 시작되기 전에 끝났다**(빌드·push·scp 실패) — 서버의 설정 파일·`.env` 는 그대로다(scp 는 `incoming/` 에만 쓴다). re-run 해도 된다.
2. **스크립트가 아래 오류 줄 하나를 끝 줄로 찍고 스스로 끝났고, `배포 설정 검증 통과 — compose·Caddyfile 반영 완료` 가 없다** — 설정 파일을 교체하기 전에 멈췄다. 서버는 그대로이고 re-run 해도 된다(같은 검증이 또 실패하면 저장소를 고친다).
   - `incoming/ 에 docker-compose.yml·Caddyfile 이 없습니다 — 스테이징 실패`
   - `새 docker-compose.yml 검증 실패 — 기존 설정 유지·배포 중단`
   - `.env 의 … 가 비었거나 base64 32바이트 키가 아닙니다 — 기존 설정 유지·배포 중단`(저장소가 아니라 서버 `.env` 를 고친 뒤 re-run 한다. 고치기 전에는 `docker compose up -d` 를 하지 않는다 — 옛 백엔드가 잘못된 `.env` 로 다시 만들어진다. **이미 쓰던 키**라면 새로 만들지 않는다 — 바꾸면 저장된 계좌번호·명단을 풀 수 없다. 옛 백엔드가 아직 떠 있으니 그 값을 먼저 쓰고(`docker compose exec -T backend printenv <오류 줄에 나온 키 이름>` — 값이 화면에 찍힌다. 다른 키의 값을 넣어도 검사와 기동은 통과하므로 이름을 꼭 맞춘다), 없으면 서버 밖 사본을 쓴다. **처음 넣는 키**라면 `openssl rand -base64 32` 로 만들고 다른 키와 같은 값을 쓰지 않는다 — [`README.md`](./README.md) 의 `.env` 핵심값)
   - `새 docker-compose.yml 에서 caddy 이미지를 읽지 못했습니다 — 기존 설정 유지·배포 중단`
   - `새 Caddyfile 검증 실패(검증 이미지 pull 실패일 수도 있음) — 기존 설정 유지·배포 중단`
   - `새 백엔드 이미지를 받지 못했습니다 — 기존 설정 유지·배포 중단: …`
3. **`되돌리기 확인 — docker-compose.yml·Caddyfile·BACKEND_IMAGE 는 배포 전 상태입니다` 가 있고 `되돌린 설정으로 컨테이너를 다시 띄우지 못했습니다 — …` 가 없다** — 스크립트가 배포 전 상태로 되돌리고 다시 띄웠다. 원인은 `배포가 끝나지 않았습니다 — …` 바로 앞의 오류 줄이다(`설정 파일 교체 실패 — 배포 중단`·`.env 의 BACKEND_IMAGE 반영 실패 — 배포 중단`·`docker compose up 실패 — 직전 이미지로 롤백: …`·`backend 가 healthy 에 도달하지 못했습니다 — 직전 이미지로 롤백: …`, 그 밖이면 그 앞에서 실패한 명령의 출력). 원인을 본 뒤 re-run 해도 된다. caddy 가 Up 이 아니면 아래 'caddy 가 뜨지 않는다', backend 가 내려가 있으면 위 장애 대응 런북 3번으로 간다.
4. **`이미지 배포는 성공, Caddy 설정 반영 실패` 로 끝났다** — 위 문단의 상태다. re-run 하지 않고 아래 '배포 잡이 `Caddy 설정 반영 실패` 로 끝났다' 를 따른다.
5. **`이미지 배포는 성공, 배포 뒤 확인 실패 — 되돌리지 않음·수동 확인 필요: …` 로 끝났다**('Deploy over SSH' 의 끝 줄이거나, 그 단계는 `배포 완료: …` 로 끝나고 다음 'Post-deploy check from outside' 단계의 끝 줄이다) — 배포는 끝났고 스크립트는 되돌리지 않았다. re-run 하지 않고 위 [배포 직후 확인](#배포-직후-확인) 의 실패 문구별 할 일을 따른다.
6. **그 밖 전부**(`되돌리기 실패 — …`·`되돌린 설정으로 컨테이너를 다시 띄우지 못했습니다 — …` 가 있다, 판단이 서지 않는다) — re-run 하지 않고 아래 '상태를 모를 때' 로 간다.

**새 파일이 서버에 남은 채 끝난 배포 잡을 re-run 하지 않는다.** re-run 은 지금 파일을 먼저 `.bak` 으로 복사하므로 되돌릴 사본(배포 전 파일)이 사라진다 — `Caddy 설정 반영 실패` 뒤라면 `docker-compose.yml.bak` 이 2.11.9 로 덮인다.

아래는 모두 서버 배포 디렉터리(`/home/ubuntu/duing`)에서 하고, 파일은 `cp` 로 덮는다(Caddyfile 은 단일 파일 bind mount — `mv`·편집기 저장 금지). caddy 만 다시 띄울 때는 `docker compose up -d --no-deps caddy` 로 한다 — compose 에서 caddy 는 backend 에 `depends_on` 이 걸려 있어 `--no-deps` 가 없으면 backend 까지 함께 올리고, `.env` 의 `BACKEND_IMAGE` 가 바뀐 상태면 backend 가 헬스 게이트 없이 새 이미지로 다시 만들어질 수 있다. backend 도 내려가 있으면 위 장애 대응 런북 3번으로 따로 띄운다.

- **상태를 모를 때 — 디스크를 한 벌로 맞추고, 컨테이너를 디스크에 맞춘다** — 위 끝 줄 가르기의 첫 항목(취소·SSH 오류·제한 시간)이나 6번에서 온다. 두 설정 파일·`.env`·컨테이너가 배포 전 것인지, 새 것인지, 그 중간인지 로그로는 모른다. 위험한 것은 caddy 가 2.11.4 로 떠 있으면서 :443 HTTP/2 를 켜는 상태다. 디스크의 Caddyfile 이 새 형태면 caddy 가 한 번 다시 시작되거나(메모리 초과·재부팅) reload 될 때 그렇게 뜬다. 서버가 다시 켜질 때 옛 caddy 가 새 Caddyfile 을 이미 읽었으면 지금 그렇게 떠 있다.

  원칙:

  - 디스크를 맞추기 전에는 caddy 를 restart·reload 하지 않고(`EDGE-EMERGENCY.md` 비상 모드의 reload 포함) 서버를 재부팅하지 않는다. 디스크가 안전한 짝으로 확인된 뒤(3단계)의 reload 는 5단계에서 메모리의 설정이 디스크와 다를 때만 한다.
  - **실패한 배포는 배포 전 상태로 끝낸다.** 새 backend 가 멀쩡히 떠 있어도 디스크·`.env`·컨테이너가 모두 새 것으로 한 벌이 아니면 되돌린다 — 스크립트도 헬스 게이트 전에 출력이 끊기면 그렇게 한다. 헬스 게이트를 통과한 뒤 끊겨 모두 새 것으로 한 벌이면 배포는 끝난 것이다(아래 (나)). 되돌렸으면 그 뒤 re-run 한다.
  - 이 실행이 서버 파일을 건드렸는지는 **두 `.bak` 의 시각**으로 안다. 스크립트는 설정 파일을 교체하기 직전에 `.bak` 을 만든다.

  **먼저 서버의 배포 스크립트가 끝났는지 본다.** 잡이 취소·SSH 오류·제한 시간으로 끝나도 서버의 배포 스크립트는 다음 출력을 찍을 때까지 돌고, 헬스 게이트 전이었으면 이어서 종료 트랩이 되돌리기(`docker compose pull backend`·`up -d` — backend 정지 유예까지 몇 분)를 한다. 그 사이에 본 상태는 중간 상태이고, 아래 되돌리기의 `up -d`·re-run·다음 main 배포가 트랩과 겹친다.

  ```bash
  pgrep -c -f '^bash -c'    # ssh-action 이 띄운 배포 스크립트(bash -c)가 돌고 있으면 1 이상 — 0 이 될 때까지 30초마다 다시 본다
  ```

  `-a`·`-l` 을 붙이지 않는다 — 그 명령줄에는 스크립트 본문과 ssh-action 이 `export` 로 넘긴 GHCR 토큰이 있다. 0 이 되기 전에는 Deploy Backend 를 돌리지 않는다(re-run·수동 실행·main push). 실패한 실행 뒤에 시작된 Deploy Backend 실행이 이미 있으면(대기 중 포함) — 'Deploy over SSH' 전(빌드·push·scp)이면 취소한다(서버에 닿지 않았다). 그 단계에 들었으면 취소하지 않고, 그 실행이 끝나 0 이 되기를 기다린 뒤 그 실행을 실패한 실행으로 놓고 이 절을 처음부터 다시 따른다(성공으로 끝났어도 트랩과 겹쳐 돌았을 수 있다). 10분이 지나도 0 이 아니면 `TZ=UTC ps -o pid=,lstart= -p "$(pgrep -d, -f '^bash -c')"` 의 시작 시각을 실패한 실행의 시작 시각(아래 판정 앞 문단)과 견준다 — 그보다 먼저 시작한 것은 이 배포가 아니니 빼고 센다. 남은 것이 없으면 끝난 것이고, 있으면 계속 기다린다.

  그다음 상태를 본다. 이 블록은 읽기만 한다 — 통째로 붙여 넣어도 서버가 바뀌지 않고, compose 파일이 깨져 있어도 끝까지 돈다.

  ```bash
  cd /home/ubuntu/duing
  date -u '+지금 %F %T UTC'
  TZ=UTC ls -l --time-style='+%F %T UTC' docker-compose.yml.bak Caddyfile.bak docker-compose.yml Caddyfile    # 크기와 고친 시각(UTC)
  for f in docker-compose.yml.bak docker-compose.yml; do echo "$f: $(grep -E '^ *image: caddy' "$f" 2>/dev/null | grep -oE 'caddy:[^ #]+' || echo 태그 없음)"; done
  grep -cE '^[[:space:]]*protocols[[:space:]].*h2' Caddyfile.bak Caddyfile    # :443 HTTP/2 를 켜는 protocols 줄 수 — 0 = HTTP/1.1 전용
  cmp -s docker-compose.yml.bak docker-compose.yml && cmp -s Caddyfile.bak Caddyfile && echo "디스크 = .bak" || echo "디스크 ≠ .bak"
  docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.Status}}'    # 멈춘 컨테이너도 보인다 — caddy·backend 의 이미지와 상태
  docker exec duing-caddy-1 curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]' || echo "되읽기 실패"    # 떠 있는 caddy 가 지금 쓰는 프로토콜(서버마다 한 줄) — 이름은 위 caddy 줄의 이름
  grep '^BACKEND_IMAGE=' .env
  ```

  되읽기(`"protocols":…` 줄)는 떠 있는 caddy 의 메모리 설정이지 디스크가 아니다. 디스크와 같으면 되읽기가 두 줄이고, `h2` 가 든 줄 수가 `Caddyfile:` 줄의 값과 같다(0 = `["h1"]` 두 줄, 1 = `["h1","h2"]` 한 줄 + `["h1"]` 한 줄).

  실패한 실행의 시작 시각은 로컬에서 `gh run view <실행 ID> --json startedAt -q .startedAt` 으로 본다(끝의 `Z` = UTC — 위 `ls` 의 시각과 그대로 견준다). 실행 화면에 보이는 시각은 브라우저 시간대(대개 KST = UTC+9)라 9시간을 빼서 견준다. Slack 알림의 `시간:` 은 잡이 **끝난** 시각(KST)이라 시작 시각으로 쓰지 않는다. 이 실행이 만든 `.bak` 은 빌드·push·scp 뒤라 시작 시각보다 늦다. 실패한 실행의 이미지는 `ghcr.io/rublerubitz/duing-backend:<그 실행의 커밋 SHA>` 다.

  판정 — 위에서부터 처음 맞는 하나를 따른다.

  - (가) **`ls` 의 두 `.bak` 시각이 모두 실패한 실행의 시작 시각보다 앞이고, 떠 있는 caddy 가 디스크와 맞다** — `docker ps -a` 의 caddy 줄 이미지가 `docker-compose.yml:` 줄의 태그와 같고, 그 태그가 2.11.8 미만이면 되읽기가 `"protocols":["h1"]` 두 줄이다(`h2` 가 없다). 이 실행은 교체에 닿지 않았다. 아무것도 되돌리지 않는다 — 오래된 `.bak` 으로 되돌리면 정상 서버를 옛 설정으로 덮는다. backend 가 `(healthy)` 면 끝이고 re-run 해도 된다(caddy 가 Up 이 아니면 아래 'caddy 가 뜨지 않는다', backend 가 healthy 가 아니면 위 장애 대응 런북 3번). 시각은 앞인데 caddy 가 디스크와 맞지 않으면 (가) 로 끝내지 않는다 — 그 전 실행이 남긴 상태다. 두 `.bak` 의 시각 바로 전에 시작한 Deploy Backend 실행(로컬에서 `gh run list --workflow deploy-backend.yml --limit 10 --json databaseId,headSha,startedAt,conclusion`)을 '실패한 실행' 으로 놓고 처음부터 다시 가른다.
  - (나) **배포는 끝났다**(헬스 게이트를 통과한 뒤 끊겼다) — 아래가 모두 맞다.
    - `docker ps -a` 의 backend 줄 이미지가 실패한 실행의 이미지이고 상태에 `(healthy)` 가 있다.
    - 마지막 줄(`BACKEND_IMAGE=…`)도 그 이미지다.
    - `docker ps -a` 의 caddy 줄 이미지가 `docker-compose.yml:` 줄의 태그와 같다.
    - `디스크 ≠ .bak` 이다(그 릴리스가 compose·Caddyfile 을 바꾸지 않았으면 `디스크 = .bak` 이어도 된다).

    되돌리지 않는다. 아래 되돌리기의 3단계(짝 확인)와 5단계(확인 — 메모리가 디스크와 다르면 reload)만 한다. 배포가 끝났으니 re-run 할 필요가 없다.
  - (다) **`.bak` 을 믿을 수 없다** — 아래 가운데 하나라도 맞다.
    - `ls` 에 `.bak` 이 없거나(`No such file`) 크기가 0 이다.
    - 두 `.bak` 의 시각이 10초 넘게 다르다.
    - `docker-compose.yml.bak:` 줄이 `태그 없음` 이다.
    - `.bak` 짝이 금지 짝이다 — `docker-compose.yml.bak:` 줄의 태그가 2.11.8 미만(`caddy:2.11.4-alpine` 등)인데 `Caddyfile.bak:` 줄이 0 이 아니다.

    직전 성공 릴리스의 두 파일로 `.bak` 을 다시 만든다. 로컬 저장소에서(`git fetch origin` 뒤):

    ```bash
    SHA="$(gh run list --workflow deploy-backend.yml --status success --limit 1 --json headSha -q '.[0].headSha')"
    git show "${SHA:?직전 성공 실행을 못 읽었다}:deploy/docker-compose.yml" > /tmp/docker-compose.yml.release
    git show "${SHA:?직전 성공 실행을 못 읽었다}:deploy/Caddyfile" > /tmp/Caddyfile.release
    scp /tmp/docker-compose.yml.release /tmp/Caddyfile.release ubuntu@<서버 고정 IP>:/tmp/
    ```

    서버에서:

    ```bash
    cd /home/ubuntu/duing
    cp /tmp/Caddyfile.release Caddyfile.bak && cp /tmp/docker-compose.yml.release docker-compose.yml.bak
    ```

    위 상태 확인을 다시 돌려 `.bak` 이 (다) 에 걸리지 않으면 (라) 로 간다. 급하면 이 대신 아래 '손으로 내릴 때' 로 디스크를 2.11.4 + HTTP/1.1 전용(언제나 안전한 짝)으로 맞추고, 아래 되돌리기의 2단계부터 이어 간다.
  - (라) **그 밖** — 이 실행이 교체했고 `.bak` 을 믿을 만하다. 아래 되돌리기로 간다.

  **되돌리기** — 다섯 단계다. 다시 돌려도 결과가 같다.

  1단계 — 두 파일을 `.bak` 으로 덮고 확인한다. 상태 확인이 `디스크 = .bak` 이면 이 단계를 건너뛰고 2단계로 간다(두 파일을 다시 쓰지 않는다). 블록은 Caddyfile 을 먼저, 내용이 다른 파일만 덮는다 — 배포 스크립트의 되돌리기와 같은 꼴이다. compose 를 먼저 덮으면 그 사이가 '2.11.4 compose + 새 Caddyfile' 일 수 있고, `cp` 는 대상을 자른 뒤 쓰므로 디스크가 가득 찼을 때 같은 내용을 다시 쓰면 멀쩡한 파일을 망가뜨린다.

  ```bash
  cd /home/ubuntu/duing
  { cmp -s Caddyfile.bak Caddyfile || cp Caddyfile.bak Caddyfile; } && { cmp -s docker-compose.yml.bak docker-compose.yml || cp docker-compose.yml.bak docker-compose.yml; }
  cmp -s Caddyfile.bak Caddyfile && cmp -s docker-compose.yml.bak docker-compose.yml && echo "두 파일이 .bak 과 같다" || echo "멈춘다 — 두 파일이 .bak 과 다르다"
  ```

  마지막 줄이 `두 파일이 .bak 과 같다` 일 때만 아래로 간다. `멈춘다` 면 `cp` 가 실패했다(바로 위의 `cp:` 오류 — 디스크 가득 참 등). 원인을 푼 뒤 이 블록을 다시 돌린다. 그동안 `docker compose up -d` 를 치지 않는다.

  2단계 — **`.env` 를 배포 전 태그로 고칠 때.** 상태 확인의 마지막 줄(`BACKEND_IMAGE=…`)이 실패한 실행의 이미지일 때만 고친다. 그 밖의 값이면 스크립트가 되돌렸거나 건드리지 않은 것이니 그대로 두고 3단계로 간다.

  고칠 값(배포 전 이미지)은 실패한 실행의 로그에서 스크립트가 교체 전에 찍는 `직전 이미지(롤백 기준): …` 줄의 값이다(위의 출력 줄 규칙대로 본다). 그 줄이 없을 때만(로그가 그 전에 끊겼다) `ghcr.io/rublerubitz/duing-backend:<직전 성공 실행의 커밋 SHA>` 를 쓴다(로컬에서 `gh run list --workflow deploy-backend.yml --status success --limit 1 --json headSha -q '.[0].headSha'` — 그 사이 `이미지 배포는 성공, Caddy 설정 반영 실패` 로 끝난 실행이 있으면 그 실행의 SHA). 예외는 실패한 실행이 re-run 일 때다(로컬에서 `gh run view <실행 ID> --json attempt -q .attempt` 가 2 이상) — 실패한 re-run 은 성공 목록에서 빠져, 위 명령이 그보다 앞에 만들어진 실행을 내놓을 수 있다. 그때 앞 시도가 성공했으면(`gh run view <실행 ID> --attempt <앞 번호> --json conclusion -q .conclusion` 이 `success`) 배포 전 이미지는 실패한 실행의 이미지 그대로라 고칠 것이 없다. 그 이미지가 서버에 있는지 본다(배포 때 정리는 태그 없는 이미지만 지운다 — `EDGE-EMERGENCY.md` 1-1 의 직전 태그 찾기와 같은 목록이다).

  ```bash
  docker images ghcr.io/rublerubitz/duing-backend --format '{{.Tag}}\t{{.CreatedAt}}'    # 새 것이 위 — 배포 전 이미지의 태그가 있는지 본다
  ```

  그 이미지를 아래 블록의 `BEFORE_IMAGE=` 줄에 넣어 실행한다. 넣지 않고 돌리면 그 줄이 문법 오류로 멈추고 `sed` 도 `배포 전 이미지를 넣지 않았다` 로 멈춘다. `unset` 줄은 같은 세션에 남은 옛 값이 쓰이지 않게 한다.

  ```bash
  cd /home/ubuntu/duing
  unset BEFORE_IMAGE
  BEFORE_IMAGE=<배포 전 이미지>
  sed -i "s|^BACKEND_IMAGE=.*|BACKEND_IMAGE=${BEFORE_IMAGE:?배포 전 이미지를 넣지 않았다}|" .env
  grep '^BACKEND_IMAGE=' .env                                          # 배포 전 이미지
  ```

  3단계 — 디스크 짝을 확인한다(읽기만 한다). 짝 검사는 아래 '손으로 내릴 때' 의 검사와 같은 꼴이다.

  ```bash
  cd /home/ubuntu/duing
  tag="$(grep -E '^ *image: caddy' docker-compose.yml | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)"
  h2="$(grep -cE '^[[:space:]]*protocols[[:space:]].*h2' Caddyfile)"
  if [ -z "$tag" ]; then echo "멈춘다 — compose 에 caddy 태그가 없다"; elif [ "$h2" != 0 ] && [ "$(printf '%s\n' "$tag" 2.11.8 | sort -V | head -n 1)" != 2.11.8 ]; then echo "멈춘다 — 금지 짝: caddy ${tag} + :443 HTTP/2"; else echo "금지 짝 아님 — caddy ${tag}, h2 줄 ${h2}"; fi
  ```

  마지막 줄이 `금지 짝 아님` 일 때만 다음으로 간다(되돌리는 중이면 4단계, 판정 (나) 에서 왔으면 5단계). `멈춘다` 면 아래 '손으로 내릴 때' 로 디스크를 맞춘 뒤 이 블록을 다시 돌린다.

  4단계 — 컨테이너를 디스크와 `.env` 에 맞춘다.

  ```bash
  cd /home/ubuntu/duing
  docker compose up -d
  ```

  바뀐 것만 다시 만든다. backend 가 새 이미지로 떠 있었으면 배포 전 이미지로 돌아가며 수십 초 끊긴다. caddy 는 compose 의 caddy 설정(태그 등)이 바뀔 때만 다시 만들어진다 — 디스크를 되돌려도 태그가 같으면 떠 있는 caddy 의 메모리 설정은 그대로다(5단계에서 본다). `up -d` 가 실패하면 출력으로 가른다 — caddy 쪽이면 아래 'caddy 가 뜨지 않는다', backend 쪽이면 위 장애 대응 런북 3번으로 간다.

  5단계 — 확인한다(읽기만 한다). backend 가 healthy 가 되기까지 2분쯤 걸릴 수 있다 — 다시 돌려도 된다.

  ```bash
  cd /home/ubuntu/duing
  docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.Status}}'    # caddy 이미지 = 디스크 태그, backend 이미지 = .env 의 이미지이고 (healthy)
  docker compose exec -T caddy caddy version                      # 디스크 태그와 같은 버전
  grep -cE '^[[:space:]]*protocols[[:space:]].*h2' Caddyfile    # 디스크 Caddyfile 의 h2 줄 수
  docker exec duing-caddy-1 curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'    # 메모리의 프로토콜 — 두 줄이고, h2 가 든 줄 수가 바로 위 값과 같아야 한다
  ```

  되읽기가 디스크와 다르면(두 줄이 아니거나 `h2` 가 든 줄 수가 바로 위 값과 다르다) 메모리의 설정이 디스크와 다르다 — 서버가 다시 켜질 때 옛 caddy 가 새 Caddyfile 을 읽었거나, 태그가 같아 4단계가 caddy 를 다시 만들지 않았다. 3단계가 `금지 짝 아님` 이었으면 아래로 메모리를 디스크에 맞추고 위 블록을 다시 돌린다. 떠 있는 caddy 가 2.11.8 미만인데 `h2` 가 보이면 미루지 않는다 — 지금 금지 조합이 떠 있다.

  ```bash
  cd /home/ubuntu/duing
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  ```

  caddy 버전이 디스크 태그와 같고, 되읽기가 디스크와 같고, backend 가 `(healthy)` 면 디스크·`.env`·컨테이너·메모리가 한 벌로 맞았다. 되돌렸으면 **이제 re-run 해도 된다** — re-run 은 지금 파일로 `.bak` 을 다시 만들고, `.env` 의 직전 이미지가 배포 전 이미지라 실패하면 스크립트가 파일과 이미지를 함께 되돌린다. caddy 가 Up 이 아니면 아래 'caddy 가 뜨지 않는다' 로 간다(디스크가 이미 `.bak` 이라 `diff` 가 비는 것이 정상이다).
- **배포 잡이 `Caddy 설정 반영 실패` 로 끝났다** — 먼저 지금 상태를 본다.

  ```bash
  cd /home/ubuntu/duing
  docker compose ps caddy                                   # Up 인가(Restarting·Exited 면 죽어 있다)
  docker compose exec -T caddy caddy version                # 떠 있으면 버전
  docker compose exec -T caddy curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'
  grep -E '^ *image: caddy' docker-compose.yml docker-compose.yml.bak
  grep -cxF $'\tservers :443 {' Caddyfile Caddyfile.bak     # 0 = 옛 형태(전역 servers · protocols h1)
  ```

  - caddy 가 Up 이고 `v2.11.9`, 되읽기가 `"protocols":["h1"]` 두 줄이면 2.11.9 + 옛 Caddyfile(HTTP/1.1 전용)로 돌고 있다. 안전한 조합이고 API 는 산다. 급히 바꾸지 않는다 — `docker compose logs --tail 100 caddy` 로 새 Caddyfile 이 왜 뜨지 못했는지 보고, 저장소에서 고치거나 2.11.9 전환 PR 을 되돌리는 PR 로 맞춘다.
  - caddy 가 Up 이 아니면 아래 'caddy 가 뜨지 않는다' 로 간다.
  - Up 인데 되읽기에 `["h1","h2"]` 가 있으면 컨테이너는 새 설정으로 떠 있고 파일만 옛 것이다. `docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile` 로 파일(옛 설정)과 맞춘 뒤 첫 경우로 본다. 떠 있는 caddy 가 2.11.8 미만이면 이 reload 를 하지 않는다 — 아래 갈래로 간다.
  - **떠 있는 caddy 가 2.11.8 미만이다**(2.11.8 미만으로 **내리는** 배포) — reload 하지 않는다. 헬스 통과 뒤 reload 가 실패하면 스크립트가 `Caddyfile.bak`(내리기 전의 새 형태)을 되돌리므로, 디스크의 Caddyfile 이 :443 HTTP/2 일 수 있다(위 블록의 `Caddyfile:1`). 그대로 reload 하거나 다시 시작되면 2.11.4 + :443 HTTP/2 가 뜬다. 되읽기나 디스크에 `h2` 가 보이면 아래 '손으로 내릴 때' 로 간다 — compose 의 태그가 이미 내린 버전이라 그 절의 `docker compose up -d --no-deps caddy` 는 caddy 를 다시 만들지 않는다. 되읽기에 `h2` 가 남으면 그 절 끝 문단처럼 reload 로 반영한다.
- **caddy 가 뜨지 않는다(API 전체 불통)** — `docker compose ps caddy` 가 Up 이 아니거나 `docker compose logs --tail 50 caddy` 에 기동 오류가 있다.
  되돌리기 전에 원인을 가른다 — **로그나 `up -d` 출력(배포 잡 로그, 또는 손으로 다시 친 `docker compose up -d --no-deps caddy` 의 출력)이 설정·버전 탓인 기동 오류를 가리킬 때만 되돌린다.** 배포와 무관하게 내려갔으면(OOM 등 — 설정 오류가 없다) 되돌리지 않고 `docker compose up -d --no-deps caddy` 로 다시 띄운 뒤 로그를 본다 — 다시 띄워도 로그나 `up -d` 출력이 설정·버전을 가리키며 뜨지 않으면 아래 복원으로 이어 간다. 설정·버전 탓인데 아래 `diff` 두 개가 아무것도 찍지 않으면 `.bak` 이 지금 파일과 같아 되돌릴 사본이 없다(실패한 전환 잡을 re-run 해 `.bak` 이 지금 파일과 같아진 경우 등) — 아래 '손으로 내릴 때' 로 간다. 단 디스크를 이미 배포 전 파일로 되돌렸으면 — 배포 잡이 `되돌리기 확인 — docker-compose.yml·Caddyfile·BACKEND_IMAGE 는 배포 전 상태입니다` 를 찍고 끝났거나, 위 '상태를 모를 때' 를 따라 맞췄다 — `diff` 가 비는 것이 정상이다. '손으로 내릴 때' 로 가지 않고, 배포와 무관하게 내려간 경우처럼 `docker compose up -d --no-deps caddy` 로 다시 띄운 뒤 로그를 본다.

  ```bash
  cd /home/ubuntu/duing
  docker compose logs --tail 50 caddy                                     # 설정·버전 탓인 기동 오류인가
  diff docker-compose.yml.bak docker-compose.yml; diff Caddyfile.bak Caddyfile    # 아무것도 안 찍히면 되돌릴 사본이 없다
  ```

  설정·버전 탓이면 배포 워크플로가 파일을 바꾸기 직전에 만든 `docker-compose.yml.bak`·`Caddyfile.bak` 을 **둘 다** 되돌린다 — 하나만 되돌리면 버전과 Caddyfile 이 어긋날 수 있다(예: 옛 버전 + 새 Caddyfile(:443 HTTP/2)).
  `.bak` 은 배포마다 그 직전 파일로 덮이므로, 무엇이 들어 있어야 맞는지는 때에 따라 다르다. 짝은 compose 의 caddy 태그와 Caddyfile 형태로 본다 — `2.11.4-alpine` 이면 옛 형태(`servers :443 {` 0줄), `2.11.9-alpine` 이면 새 형태(1줄). 같은 배포에서 나왔으면 두 파일의 시각도 몇 초 안이다.
  - **2.11.9 전환 배포가 만든 `.bak` 이 남아 있는 동안**(전환 배포 뒤로 Deploy Backend 가 다시 돈 적이 없다 — 그 잡의 re-run 도 '다시 돈 것'이다): 두 `.bak` 은 2.11.4·옛 형태여야 한다. 짝을 보고 둘 다 되돌린다.
  - **그 뒤(전환 배포 다음 배포부터)**: 두 `.bak` 은 직전 정상본이다(보통 2.11.9·새 형태). 버전으로 판정하지 않는다 — 둘이 짝이 맞는지만 보고 둘 다 되돌린다. 짝이 깨졌으면(2.11.9·옛 형태 — 대개 실패한 전환 잡을 re-run 한 흔적이다) 되돌릴 사본이 없으니 되돌리지 않고 아래 '손으로 내릴 때' 로 간다.

  ```bash
  cd /home/ubuntu/duing
  ls -l --time-style=full-iso docker-compose.yml.bak Caddyfile.bak    # 두 시각이 몇 초 안이어야 한다(같은 배포)
  grep -E '^ *image: caddy' docker-compose.yml.bak                     # 전환 배포의 .bak 이면 2.11.4-alpine
  grep -cxF $'\tservers :443 {' Caddyfile.bak                          # 짝: 2.11.4-alpine ↔ 0(옛 형태), 2.11.9-alpine ↔ 1(새 형태)
  ```

  두 시각이 몇 초 안이고 `image:` 태그와 `servers :443 {` 줄 수가 짝(2.11.4-alpine ↔ 0, 2.11.9-alpine ↔ 1)일 때만 — 전환 배포의 `.bak` 이 남아 있는 동안이면 2.11.4-alpine·0 일 때만 — 아래를 실행한다. 짝이 깨졌으면 아래를 실행하지 않고 '손으로 내릴 때' 로 간다.

  ```bash
  cd /home/ubuntu/duing
  cp docker-compose.yml.bak docker-compose.yml
  cp Caddyfile.bak Caddyfile
  docker compose up -d --no-deps caddy
  docker compose exec -T caddy caddy version                           # .bak 의 버전(전환 배포의 .bak 이면 v2.11.4)
  curl -sS -o /dev/null -w '%{http_code} %{http_version}\n' https://api.duings.com/actuator/health    # 200 과 1.1(옛 형태) 또는 2(새 형태)
  ```

  그 뒤 저장소를 서버와 맞춘다 — 전환 배포의 `.bak` 을 되돌렸으면 2.11.9 전환 PR 을 되돌리는 PR 로(되돌리면 CI 검사도 HTTP/1.1 전용으로 함께 돌아간다), 그 뒤 배포의 `.bak` 을 되돌렸으면 마지막 배포가 바꾼 compose·Caddyfile 을 되돌리는 PR 로 맞춘다. 맞추기 전에 Deploy Backend 가 돌면 저장소 파일로 다시 덮인다.
  짝 맞는 2.11.9 `.bak` 으로 되돌려도 뜨지 않고 `docker compose logs --tail 50 caddy` 가 Caddy 2.11.9 자체의 문제(panic 등)를 가리키면 아래 '손으로 내릴 때' 로 간다.
- **HTTP/2 만 문제다**(HTTP/2 로 붙는 요청만 실패하거나 caddy 로그에 panic) — 버전은 두고 :443 을 `protocols h1` 로 내린다(2026-10-24 #1563 과 같은 방식).

  ```bash
  cd /home/ubuntu/duing
  cp Caddyfile Caddyfile.before-h1
  sed $'s/^\t\tprotocols h1 h2$/\t\tprotocols h1/' Caddyfile > /tmp/Caddyfile.h1
  docker compose exec -T caddy caddy validate --config - --adapter caddyfile < /tmp/Caddyfile.h1
  grep -cE '^[[:space:]]*protocols[[:space:]].*h2' /tmp/Caddyfile.h1    # 0 이어야 한다
  ```

  validate 가 통과했고 마지막 줄(검사)이 0 일 때만 아래를 실행한다. 검사가 0 이 아니면 서버의 protocols 줄이 저장소 글자와 달라(끝 공백·공백 들여쓰기·줄 끝 주석·`h2 h1` 순서 등) sed 가 바꾸지 못한 것이다 — 거기서 멈추고, `/tmp/Caddyfile.h1` 에서 그 줄(`-c` 를 `-n` 으로 바꾸면 보인다)을 손으로 `protocols h1` 로 고친 뒤 위 블록의 마지막 두 줄(validate·검사)만 다시 돌린다(sed 줄을 다시 돌리면 고친 사본이 덮인다).

  ```bash
  cd /home/ubuntu/duing
  cp /tmp/Caddyfile.h1 Caddyfile
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  docker compose exec -T caddy curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'    # 둘 다 ["h1"]
  ```

  바깥에서 `curl -sS -o /dev/null -w '%{http_version}\n' --http2 https://api.duings.com/actuator/health` → `1.1`. 저장소는 :443 을 `protocols h1` 로 바꾸는 후속 PR 로 맞추는데, **같은 PR 에서 `.github/workflows/deploy-config-ci.yml` 의 :443 프로토콜 검사(① — 지금 기대값 `["h1","h2"]`)도 `["h1"]` 로** 바꿔야 Gate 를 통과한다(버전 하한 검사 ④ 는 :443 에 h2 가 없으면 저절로 건너뛴다). 그 PR 이 들어가기 전에 Deploy Backend 가 돌면 서버가 저장소의 `h1 h2` 로 돌아간다.
- **손으로 내릴 때**(되돌릴 짝 맞는 `.bak` 없이 서버를 2.11.4 에 맞춰야 할 때만 — 위 'caddy 가 뜨지 않는다' 에서 되돌릴 사본이 없거나(`diff` 가 비었다·`.bak` 짝이 깨졌다) 짝 맞는 2.11.9 `.bak` 으로 되돌려도 2.11.9 가 뜨지 않을 때(2.11.9 자체가 원인), 또는 위 '상태를 모를 때' 에서 `.bak` 을 믿을 수 없거나(판정 (다)) 디스크 짝이 금지 짝일 때(되돌리기 3단계)) — 태그만 2.11.4 로 내리지 않는다. 2.11.8 미만 빌드는 Go HTTP/2 서버 DoS 수정이 없으니 :443 을 `protocols h1` 로 함께 바꾼다. 주소별 `servers` 문법은 2.11.4 도 받는다(2026-11-18 확인).

  ```bash
  cd /home/ubuntu/duing
  cp docker-compose.yml docker-compose.yml.before-down
  cp Caddyfile Caddyfile.before-down
  sed $'s/^\t\tprotocols h1 h2$/\t\tprotocols h1/' Caddyfile > /tmp/Caddyfile.down      # 옛 형태 파일이면 바뀌는 것이 없다
  sed 's/2\.11\.9-alpine/2.11.4-alpine/' docker-compose.yml > /tmp/docker-compose.yml.down
  grep -E '^ *image: caddy' /tmp/docker-compose.yml.down                               # 2.11.4-alpine 이어야 한다
  docker run --rm -i "$(grep -E '^ *image: caddy' /tmp/docker-compose.yml.down | awk '{print $2}')" caddy validate --config - --adapter caddyfile < /tmp/Caddyfile.down
  grep -cE '^[[:space:]]*protocols[[:space:]].*h2' /tmp/Caddyfile.down                  # 0 이어야 한다
  ```

  `image:` 줄이 `2.11.4-alpine` 이고 validate 가 통과했고 마지막 줄(검사)이 0 일 때만 아래를 실행한다. 검사가 0 이 아니면 위 'HTTP/2 만 문제다' 의 안내대로 `/tmp/Caddyfile.down` 에서 그 줄을 손으로 `protocols h1` 로 고치고, 위 블록의 마지막 두 줄(validate·검사)만 다시 돌린다.

  ```bash
  cd /home/ubuntu/duing
  cp /tmp/Caddyfile.down Caddyfile
  cp /tmp/docker-compose.yml.down docker-compose.yml
  docker compose up -d --no-deps caddy
  docker compose exec -T caddy caddy version                                             # v2.11.4
  docker compose exec -T caddy curl -s localhost:2019/config/apps/http/servers | grep -o '"protocols":\[[^]]*\]'    # 두 줄 모두 ["h1"] — 한 줄뿐이면 :443 에 protocols 줄이 없다(2.11.4 기본값은 h1 h2 h3 라 HTTP/2 가 켜진다)
  ```

  이미 한 번 적용한 뒤 Caddyfile 만 다시 고쳐 적용할 때는(예: 되읽기가 한 줄뿐이다) 앞 블록을 처음부터 다시 돌리지 않는다 — 사본 만들기 줄이 `.before-down` 을 이미 내린 파일로 덮는다. `/tmp/Caddyfile.down` 의 `servers :443 {` 블록 안에 `protocols h1` 줄을 넣고(들여쓰기는 같은 블록의 다른 줄과 같게), 앞 블록의 마지막 두 줄(validate·검사)로 확인한 뒤 `cp /tmp/Caddyfile.down Caddyfile` 한다. 태그가 같아 `docker compose up -d --no-deps caddy` 가 컨테이너를 다시 만들지 않으니 `docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile` 로 반영하고, 위 블록의 되읽기 줄로 두 줄 모두 `["h1"]` 인지 다시 본다.

  '상태를 모를 때' 에서 왔으면 2.11.9 가 원인이 아니니 저장소는 그대로 두고, 그 절의 되돌리기 2단계(`.env`)부터 이어 간다 — 1단계는 하지 않는다(내린 파일을 `.bak` 으로 덮는다). 그 밖에는 저장소를 2.11.9 전환 PR 을 되돌리는 PR 로 맞춘다. 그 PR 이 들어가기 전에 Deploy Backend 가 돌면(main push·re-run·수동 실행) 서버가 저장소의 2.11.9·:443 `h1 h2` 로 다시 덮인다.
- **일반 경로**: 2.11.9 전환 PR 을 통째로 되돌리는 PR 을 develop 에 머지하고 main 으로 내보낸다(배포가 두 파일을 함께 되돌리고, CI 검사도 함께 돌아간다).

## 미커버 (후속)

- 서버 내부 지표(Hikari pool·CPU/RSS·p95)와 request ID 추적 — 감사 12번 본대응.
- unhealthy 시 자동 재시작(autoheal 류) — 단일 인스턴스에선 DB 순단 보호를 위해 의도적으로 미도입(compose 주석 참조).
- 5xx 비율 알림(현재는 가용성만) — Sentry alert rule 로 보완 가능.
