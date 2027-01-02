# 배포 (백엔드 — AWS Lightsail + Docker + Caddy)

두잉 백엔드를 Lightsail VM 한 대에서 Docker 로 운영한다. Caddy 가 `api.duings.com` 의 TLS 종단과
리버스 프록시를 맡고, 백엔드 컨테이너는 내부 네트워크에서만 8080 을 노출한다.
프론트(Vercel)·DB(Supabase prod)·스토리지(R2)·메일(Resend 주 발송 + Brevo SMTP 폴백)은 외부 매니지드 서비스다.
외부 가용성 감시·장애 알림·대응 런북은 [`UPTIME.md`](./UPTIME.md), DB 백업·복원(RTO/RPO 포함)은 [`DB-RESTORE.md`](./DB-RESTORE.md),
공격·트래픽 폭증 때 Cloudflare 프록시를 다시 켜는 비상 모드와 되돌리기는 [`EDGE-EMERGENCY.md`](./EDGE-EMERGENCY.md) 참조.
동아리 등록 신청 명단에 든 분의 요청(출처 확인·처리정지)과 롤백 때 명단 수동 파기는 [`PRIVACY-REQUESTS.md`](./PRIVACY-REQUESTS.md) 참조.

## 사전 준비 (1회)

1. **Lightsail 인스턴스** 생성 + **고정 IP** 할당, Docker / docker-compose 설치.
2. **방화벽**: 22(SSH), 80, 443 인바운드만 개방(8080 은 호스트로 열지 않는다 — Caddy 경유).
3. **DNS**: `api.duings.com` A 레코드를 인스턴스 고정 IP 로 지정. Vercel Firewall 규칙 `내부 재검증 — 백엔드 서버 외 차단 (#1364)` 의 IP 조건도 이 IP 로 맞춘다(아래 Vercel 문단 참고).
4. **Resend**: `duings.com` 발신 도메인 검증(SPF/DKIM).
   **Brevo(폴백)**: 동일 발신 도메인을 Brevo 에서도 발신자 인증(SPF/DKIM)하고, SMTP 키를 발급해
   `.env` 의 `BREVO_SMTP_LOGIN`/`BREVO_SMTP_KEY` 로 주입한다(미주입 시 폴백만 비활성, 발송은 Resend 단독).
5. **GHCR (Private 패키지)**: CD 가 이미지를 push·pull 하도록 설정한다(deploy 워크플로가 GITHUB_TOKEN 으로 처리).
   패키지가 **Private** 이므로 서버에서 *수동* pull 을 하려면 먼저 classic PAT 로 로그인해야 한다:
   ```bash
   echo <PAT> | docker login ghcr.io -u <github-user> --password-stdin
   ```
   - **classic PAT** 사용을 권장한다(스코프는 `read:packages` 하나만). fine-grained PAT 는 패키지 권한 매핑이 까다로워 비권장.
   - **CD 가 SSH 로 접속하는 동일 계정**(LIGHTSAIL_USER, 기본 `ubuntu`)으로 로그인한다(`~/.docker/config.json` 은 계정별).
   - CD 자동 배포는 이 PAT 없이도 동작한다(GITHUB_TOKEN 으로 매 배포 격리 로그인). PAT 는 수동 운영·복원력용이다.

## 서버 배치

서버에 배포 디렉터리를 만들고, 이 저장소의 `deploy/docker-compose.yml`·`deploy/Caddyfile` 과
`backend/.env.example` 를 올린다. 같은 디렉터리에서 예시를 복사해 `.env` 를 만들고 운영 값으로 채운다.

```bash
cp .env.example .env   # backend 에서 가져온 .env.example 복사 → DB/JWT/R2/Resend/SENTRY_DSN 등 채움
```

`.env` 핵심값:
- `CORS_ALLOWED_ORIGINS=https://duings.com,https://www.duings.com`
- `JWT_SECRET=...`(Access Token 서명용, 최소 32바이트)
- `JWT_EXPIRY_MS` 는 어떤 값이든 넣지 않는다 — #1347 부터 Access JWT 수명은 코드 상수 30분이라 앱이 읽지 않는다. 그러나 #1347 이전 이미지는 이 값을 읽으므로(빈 값은 물론, 30분 값도 이미지에 따라 실패), 줄이 남아 있으면 그 이미지로의 롤백(같은 `.env` 를 쓰는 자동 롤백 포함)이 기동에 실패할 수 있다. 남아 있으면 **줄째 지운다**
- `AUTH_HINT_SECRET=...`(웹 Middleware UX 힌트 서명용, 최소 32바이트이며 `JWT_SECRET`과 다른 값)
- `AUTH_HINT_COOKIE_DOMAIN=.duings.com`(`.env.example` 는 빈 값이니 새 서버에도 이 값을 넣는다) — #1350 부터 운영 힌트 Cookie Domain 은 코드 상수라 앱이 이 값을 쓰지 않는다. 그러나 #1350 이전 이미지는 이 값을 기본값 없이 읽고 정확히 `.duings.com` 인지 검사하므로, 줄이 없거나 값이 다르면 그 이미지로의 롤백(같은 `.env` 를 쓰는 자동 롤백 포함)이 기동에 실패한다. **지우거나 바꾸지 않는다**
- `SENTRY_DSN=...`(운영 필수 — 빈 값이면 Sentry 비활성)
- `DUING_FRONTEND_REVALIDATE_SECRET=...`(동아리 탐색 정각·상세 변경 시·매일 00:05, 공개 행사 상세 변경 시 재생성 트리거, 32바이트 이상 — Vercel `REVALIDATE_SECRET` 과 같은 값. 비우면 트리거만 꺼지고 부팅은 정상)
- `CLUB_REGISTRATION_ENC_KEY=...`(동아리 등록 신청 명단·지도교수 암호화 키, `openssl rand -base64 32` — 비거나 32바이트가 아니면 백엔드가 기동에 실패한다 — CD 는 `FEE_ACCOUNT_ENC_KEY` 와 함께 설정 교체 전에 검사해 멈춘다. `FEE_ACCOUNT_ENC_KEY` 와 다른 값. 바꾸거나 잃으면 저장된 명단을 풀 수 없으니 **바꾸지 않는다**. 서버를 잃으면 `.env` 도 함께 사라지므로 이 키와 `FEE_ACCOUNT_ENC_KEY` 의 사본을 서버 밖에 하나 두되, DB 백업(R2)과 같은 곳에는 두지 않는다)
- `KAKAO_PROVIDER`·`KAKAO_REST_API_KEY`·`KAKAO_CLIENT_SECRET`·`KAKAO_REDIRECT_URI`·`KAKAO_LINK_TICKET_SECRET`(카카오 로그인, 선택 — 비우면 꺼진 채로 기동한다. 아래 "카카오 로그인 — 켜기·끄기·롤백 때")
- `AI_PROVIDER`·`WORKERS_AI_ACCOUNT_ID`·`WORKERS_AI_API_TOKEN`(AI 모집 초안·동아리 추천, 선택 — 비우면 둘 다 꺼진 채로 기동한다. 아래 "AI 모집 초안 — 켜기·끄기")
- `AI_RECOMMENDATION_ENABLED`(AI 동아리 추천, 선택 — 위 세 값에 더해 `true` 여야 켜진다. 아래 "AI 동아리 추천 — 켜기·끄기")
- `DB_POOL_MAX_SIZE=10`(**10 을 넘기지 말 것** — Supabase 세션 풀러 한도 15 에서 백업·관리도구 몫 5 를 남긴다. 15 로 올리면 04:15 백업이 실패한다, 2026-09-20 실사고)
- `BACKEND_IMAGE=ghcr.io/rublerubitz/duing-backend:<tag>`

웹 인증 시크릿 중 Vercel에는 백엔드와 동일한 `AUTH_HINT_SECRET`만 등록한다. `JWT_SECRET`은 백엔드 전용이므로 Vercel에
등록하거나 프론트 빌드 환경에 노출하면 안 된다. 실제 Access Token은 백엔드가
`__Host-duing_access_token` host-only Cookie로 발급하며 Domain을 지정하지 않고
`Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=1800`을 적용한다(Refresh Token Cookie
`__Secure-duing_refresh_token`은 `Path=/api/v1/auth`, 30일 — 로그인 상태 유지를 끄면 `auth_hint`까지
셋 다 세션 Cookie). `.duings.com` Domain을 사용하는
`auth_hint`는 Next.js Middleware의 로그인·역할별 리다이렉트 UX 전용이며 API 인증·권한 자료가 아니다.

Vercel에는 동아리 탐색(정각)·상세(변경 시·매일 00:05)와 공개 행사 상세(변경 시) 재생성 트리거용 `REVALIDATE_SECRET` 도 Production 환경변수로
등록한다. 백엔드 `.env` 의 `DUING_FRONTEND_REVALIDATE_SECRET` 과 같은 값이다(생성: `openssl rand -base64 48`). Vercel
환경변수는 다음 배포부터 반영되므로 등록 뒤 재배포한다. 이 경로는 Vercel Firewall 사용자 규칙
`내부 재검증 — 백엔드 서버 외 차단 (#1364)` 이 백엔드 서버 고정 IP 밖에서 오는 요청을 403 으로 막는다(서버 IP 를 바꾸면
이 규칙도 고친다 — EDGE-EMERGENCY.md 1-6). 그래서 확인은 **서버에서** 한다. 인증 없이
`curl -s -o /dev/null -w '%{http_code}' -X POST https://duings.com/api/internal/revalidate` 를 보내면 미설정이거나
32바이트 미만이면 503, 설정됐으면 401 이다. 다른 곳에서 보내면 403 이다. 유출이 의심되면 두 곳을 같은 새 값으로 함께 바꾸고, Vercel 재배포와 백엔드 재기동(`docker compose up -d`)으로 반영한다.

## 웹 인증 지원 환경

- 운영 `duings.com` / `api.duings.com`: 완전 지원.
- 로컬 `localhost:3000` / `localhost:8080`: 완전 지원. 두 프로세스 모두 호스트 문자열을
  `localhost`로 통일하고 `127.0.0.1`과 혼용하지 않는다. 로컬 `backend/.env`에서는
  `AUTH_HINT_COOKIE_DOMAIN`을 빈 값으로 두거나 설정하지 않아 Access Token과 `auth_hint`를 모두
  localhost host-only Cookie로 발급한다.
- 브라우저의 localhost Secure Cookie 예외로 HTTP localhost 개발을 지원한다. 일반 HTTP
  non-localhost 호스트에는 웹 인증 Cookie를 발급하지 않는다.
- 일반 `*.vercel.app` Preview: 인증 미지원. 인증 검증이 필요하면 `preview.duings.com`처럼 API와
  동일 사이트인 커스텀 도메인을 연결한다.

웹 인증은 디바이스별 세션과 Refresh Token(30일, 갱신마다 연장)을 쓴다. 로그아웃과 개별 세션 폐기는 그
세션만 끊는다 — 그 기기에서 이미 발급된 Access Token은 만료(최대 30분)까지 서버에서 유효하다. 모든 기기를
즉시 끊는 경로는 사용자의 모든 기기 로그아웃(`DELETE /api/v1/users/me/sessions`)과
비밀번호 변경·재설정·전화번호 변경·탈퇴, 관리자의 강제 로그아웃·계정 정지다. 이 경로들은 `token_version`을
올려 발급된 Access Token을 즉시 무효화하고, 모든 세션·Refresh Token도 함께 폐기한다 — `token_version`만
올리면 다음 갱신에서 새 Access Token이 발급된다.
로그아웃한 기기의 Access Token이 만료까지 유효한 이 30분 창은 매 요청 세션 조회를 피하려고 수용한 절충이다(#1321 L-2). 탈취가 의심되면 사용자에게
'모든 기기에서 로그아웃'이나 비밀번호 변경을 안내한다.

## 웹 인증 배포 순서

> 2026-07 웹 Cookie 전환 때의 1회성 절차다(당시 Access Token 수명은 1시간이었다).

1. 백엔드를 먼저 배포한다. 새 백엔드는 기존 모바일·이전 웹의 Bearer 인증과 새 웹 Cookie 인증을 함께
   지원한다.
2. 백엔드에 `JWT_SECRET`, `AUTH_HINT_SECRET`, `AUTH_HINT_COOKIE_DOMAIN=.duings.com`이 주입됐고 두
   Secret이 서로 다른지 확인한다.
3. Vercel에는 동일한 `AUTH_HINT_SECRET`만 주입하고 `JWT_SECRET`이 없음을 확인한다.
4. 프론트를 두 번째로 배포해 웹 API 클라이언트를 Cookie 모드로 전환한다.
5. 로그인, 새로고침, 권한 경로, 1시간 만료, 로그아웃을 운영과 같은 두 도메인에서 smoke test한다.

DB 마이그레이션은 없다. 새 프론트는 시작할 때 기존 `duing.accessToken` 저장소와 `duing_token` Cookie만
멱등 정리하며, 이미 발급된 Bearer JWT는 최대 1시간 뒤 자연 만료된다.

문제가 생기면 Bearer+Cookie 호환 계층인 새 백엔드는 유지하고 프론트만 이전 버전으로 롤백한다. 이전
프론트는 기존 `/auth/login` Bearer 경로를 계속 사용할 수 있다. 새 프론트가 `/auth/web/login`과 Cookie
인증에 의존하므로 프론트보다 백엔드를 먼저 이전 버전으로 롤백하면 안 된다.

## 실행 / 업데이트

> Private 패키지이므로 아래 `pull` 전에 위 5번의 `docker login ghcr.io`(classic PAT)가 선행돼야 한다.
> 한 번 로그인하면 토큰 만료 전까지 재부팅 후에도 유지된다. `unauthorized` 가 나면 PAT 로 재로그인한다.

```bash
docker compose pull        # GHCR 에서 최신 이미지 받기 (Private — 사전 docker login 필요)
docker compose up -d       # 기동(또는 갱신). Caddy 가 최초 기동 시 TLS 인증서 자동 발급
docker compose logs -f backend
```

DB 마이그레이션(Flyway)은 백엔드 부팅 시 자동 적용된다. 롤백은 이전 이미지 태그로 `BACKEND_IMAGE` 를
되돌린 뒤 `docker compose up -d` 한다. #1347 이전 이미지로 되돌릴 때는 먼저 `.env` 에 `JWT_EXPIRY_MS` 줄이
없는지, #1350 이전 이미지로 되돌릴 때는 `AUTH_HINT_COOKIE_DOMAIN=.duings.com` 줄이 그대로 있는지 확인한다
(위 `.env` 핵심값 참고).
V140(#1737, `bank_matching_setting.last_synced_at`) 이전 이미지로 되돌렸다가 다시 올릴 때 — 이전 이미지는 이 칸을 모르므로 롤백 동안
운영진이 은행 자동매칭을 끄거나 계좌를 바꿔도(계좌를 바꾸려면 먼저 끈다) 칸을 비우지 않는다. 그대로 다시 올리면 옛 계좌의 기억이 새 계좌의
'확인하지 못한 기간' 안내를 한 번 막을 수 있다. 다시 올리기 **전에** 롤백 이미지 컨테이너의 로그에서 끈 동아리를 떠 둔다(다시 올리면 컨테이너가
다시 만들어져 로그가 사라진다). 다시 올린 뒤 그 동아리마다 아래 SQL 을 운영 DB 에서 실행한다 — 운영 쓰기이니 club_id 를 확인한 뒤 실행한다.
로그를 못 떴으면 `WHERE` 를 `last_synced_at IS NOT NULL` 로 바꿔 전부 비워도 된다(빈 값은 #1737 이전 동작 — 이미 알린 기간 안내가 한 번 더 나올 뿐이다).

```bash
docker compose logs backend | grep 'bankAccountAudit event=BANK_ACCOUNT_UNREGISTERED'   # 롤백 동안 끈 동아리의 clubId
```

```sql
UPDATE bank_matching_setting SET last_synced_at = NULL WHERE club_id = <club_id>;
```

배포 워크플로가 헬스 게이트를 통과한 뒤 자동으로 보는 배포 직후 확인(caddy 상태·버전·재시작·protocols, 바깥 응답)과, 그것이 실패했을 때
할 일·손으로 다시 볼 명령은 [`UPTIME.md`](./UPTIME.md#배포-직후-확인) 의 '배포 직후 확인' 에 있다. 실패해도 워크플로는 되돌리지 않는다.

main push·`BACKEND_IMAGE` 롤백·배포 재실행은 매일 잡 시각을 피한다 — 23:55\~00:03(00:01 `AdminPendingSnapshotJob`, 놓친 날은 처리 대기
추이에 '기록 없음'), 00:35\~00:45(00:40 `RecruitmentAutoCloseJob`), 04:35\~04:50(04:40 `FederationInquiryPurgeJob`·04:45 `ClubRegistrationPurgeJob`), 09:25\~09:35(09:30
`ApplicationPendingReminderJob`). 매일 잡 시각에 컨테이너가 내려가 있으면 그날 실행은 건너뛴다(기동할 때 따라잡지 않는다). 건너뛴 날은 예정 시각 2시간 뒤부터 다음
실행까지 총동연 홈 '자동 작업' 카드에 '늦음'이 켜진다(판정은 마지막 기록 뒤 26시간) — 그래서 배포 직후 카드의 '정상'은 그날 잡이 돌았다는
뜻이 아니다. 도는 중에 내려가면 정상 종료가 진행 중인 잡을 최대 30초 기다려 대개 끝까지 돌고, 그보다 길게 도는 실행은 '실패'로 남거나
기록 없이 끝난다.
마이그레이션이 있는 릴리스는 그날 백업(`backup.yml`, cron 04:15 이지만 GitHub 지연으로 실제 시작은 대개 오전\~이른 오후이고 늦은 오후나 다음 날 새벽까지 밀린 날도 있다 — 실측은 [MONITORING.md](./MONITORING.md) 의 백업 경고 절)이 끝난 뒤
push 한다 — `gh run list --workflow backup.yml --event schedule --limit 1 --json status,conclusion,startedAt` 로 그날 예약 실행의 success 를 확인한다(`startedAt` 이 그날 04:15 KST 뒤, UTC 로는 전날 19:15 뒤여야 한다(12/11 의 것이면 `12-10T19:15Z` 뒤) — 전날 예약분이 자정을 넘겨 돈 것은 그날 것이 아니다).
그날 실행이 아직 없으면 늦는 것일 수 있으니 기다린다. 기다릴 수 없으면 수동 백업([DB-RESTORE.md](./DB-RESTORE.md) 의 '수동 백업')을 돌려 끝난 뒤 push 하되,
늦은 예약 실행은 따로 돈다 — 배포와 겹칠 수 있으니 push 직전에 진행 중인 백업 실행이 없는지 다시 보고(겹쳐서 자동 롤백되면 백업이 끝난 뒤 배포를 다시 돌린다 — re-run 해도 되는지는 [UPTIME.md](./UPTIME.md#caddy-롤백-증상별) 에서 잡 로그의 끝 줄로 가른다), 같은 날 돌면 그날 폴더를 덮어써 수동 백업이 뜬 마이그레이션 직전 스냅샷이 사라진다(앞선 날짜 폴더는 건드리지 않는다). 되돌릴 수 없는
마이그레이션(컬럼 DROP·백필)이면 예약 실행을 기다리거나, 수동 백업의 스냅샷을 먼저 내려받아 둔다(DB-RESTORE.md '표준 복원 절차'의 2번). Flyway 에 잠금 대기 제한이 없어 백업 등 다른 세션이
테이블을 잡고 있으면 마이그레이션이 기다리다 헬스 체크(약 100초)를 넘겨 자동 롤백된다.

### 카카오 로그인 — 켜기·끄기·롤백 때

기본은 꺼져 있다. 켜기 전에 카카오 콘솔에서 아래를 준비한다.

- 동의 항목에서 닉네임(`profile_nickname`)을 켠다 — 꺼 두면 닉네임이 오지 않아, 연결 전 확인 안내가 "카카오 계정 '○○'을(를) 연결합니다." 대신 닉네임 없는 일반 문구("지금 이 브라우저에 로그인된 카카오 계정이 연결됩니다.")로 나간다(처리방침은 닉네임을 받는다고 적는다).
- Redirect URI 에 `https://duings.com/login/kakao/callback` 을 등록한다(아래 표의 `KAKAO_REDIRECT_URI` 와 같은 값).
- Client Secret 을 발급하고 '사용함' 상태로 둔다.

켜려면 운영 `.env` 에 다섯 값을 넣고 백엔드를 다시 띄운다.

| 변수 | 값 |
|---|---|
| `KAKAO_PROVIDER` | `kakao` |
| `KAKAO_REST_API_KEY` | 카카오 콘솔의 REST API 키 |
| `KAKAO_CLIENT_SECRET` | 카카오 콘솔의 Client Secret('사용함' 상태) |
| `KAKAO_REDIRECT_URI` | `https://duings.com/login/kakao/callback` |
| `KAKAO_LINK_TICKET_SECRET` | `openssl rand -base64 48` 로 만든 값. `JWT_SECRET`·`AUTH_HINT_SECRET` 과 달라야 한다 |

- 값이 비거나 잘못되면 기동은 하되 카카오 로그인만 꺼지고 기동 로그에 `[카카오 로그인] 설정 오류` ERROR 가 남는다. 배포 뒤 이 로그가 없는지 본다. 예외로 `KAKAO_LINK_TICKET_SECRET` 에 테스트·CI 에 공개된 더미 값을 넣으면 카카오 로그인을 켜지 않았어도 운영 기동 자체가 실패한다(`JWT_SECRET`·`AUTH_HINT_SECRET` 등 다른 시크릿과 같은 운영 더미 시크릿 가드).
- 서버의 `KAKAO_REDIRECT_URI`, 카카오 콘솔의 Redirect URI, 프론트가 만드는 주소(`<사이트 주소>/login/kakao/callback`) 세 값이 같아야 한다.
- 프론트는 Vercel 운영 환경의 `NEXT_PUBLIC_KAKAO_REST_API_KEY` 로 켠다. 값을 바꾼 뒤에는 직접 Redeploy 한다.
- 켠 뒤 확인은 총동연 관리자가 아닌 계정으로 한다 — 관리자 계정은 카카오 로그인·연결이 403(`KAKAO_ADMIN_NOT_ALLOWED`)으로 막혀 있다.
- 켜는 순서는 서버 먼저다: 서버 `.env` 에 값을 넣고 재기동 → 기동 로그에 `[카카오 로그인] 설정 오류` 가 없고 `[카카오 로그인] 활성.` 이 찍힌 것을 본 뒤 → Vercel 값을 넣고 Redeploy. 반대로 하면 버튼은 보이는데 "지금은 카카오 로그인을 쓸 수 없습니다." 가 뜬다.
- 끄는 순서는 프론트 먼저다: Vercel 값을 비우고 Redeploy → 서버 `KAKAO_PROVIDER` 를 비우고 재기동.
- 끈 동안에는 회원이 연결을 해제할 화면이 없어(프론트가 카카오 관련 화면 요소를 모두 숨긴다) 카카오 회원번호가 DB 에 남는다. 다시 켤 계획 없이 오래 끌 거면 두 쪽을 다 끈 뒤 아래로 모든 연결을 해제한다(다시 켜면 회원이 설정에서 다시 연결한다).

  ```sql
  -- 모든 카카오 연결 해제 — 앱의 연결 해제와 같다(행은 남기고 deleted_at 을 채우며 회원번호를 지운다).
  UPDATE user_social_account
     SET deleted_at = NOW(), provider_user_id = NULL
   WHERE provider = 'KAKAO'
     AND deleted_at IS NULL;
  ```

- 카카오는 180일 동안 설정 변경도 API 호출도 없는 앱의 호출을 막는다(`KOE130`). 오래 꺼 뒀다가 켤 때는 콘솔에서 앱 상태를 먼저 본다.
- 저장하는 개인정보는 카카오 회원번호 하나다(`user_social_account.provider_user_id`). 연결 해제·비밀번호 변경·재설정·탈퇴·관리자 지정 때 NULL 로 지워지고, 행(회원 id·제공자·시각)은 남는다. 닉네임은 서버에 저장하지 않는다.

#### 백엔드를 이전 이미지로 되돌렸을 때

이전 이미지에는 카카오 연결 해제 처리가 없다. 되돌린 동안 탈퇴하거나 비밀번호를 바꾼 회원, 관리자로 지정된 회원의 연결이 남으므로, 새 이미지를 다시 올린 뒤 아래를 실행한다. 실행하지 않으면 탈퇴한 회원의 카카오 계정은 설정 화면에서 다른 계정에 연결할 때 "이미 다른 계정에 연결"로 거절된다(로그인 화면 경로만 남은 행을 스스로 치운다).

아래 첫째·둘째 UPDATE 와 이 절 끝의 프론트 조치는 카카오 로그인이 없는 이미지(2026-12-31 릴리스 전)로 되돌렸을 때의 것이다. 카카오 로그인이 들어 있는 이미지로 되돌렸으면 셋째 UPDATE 만 실행하고 프론트는 그대로 둔다 — 그 이미지는 비밀번호 변경·재설정·탈퇴 때 연결을 해제하고 카카오 요청도 받으며, 빠진 것은 관리자 지정 때의 해제뿐이다(둘째를 실행하면 전화번호만 바꾼 회원의 연결까지 끊긴다).

```sql
-- 탈퇴한 회원의 연결 해제
UPDATE user_social_account account
   SET deleted_at = NOW(), provider_user_id = NULL
  FROM users member
 WHERE member.id = account.user_id
   AND member.deleted_at IS NOT NULL
   AND account.deleted_at IS NULL;

-- 연결한 뒤 비밀번호(또는 전화번호)를 바꾼 회원의 연결 해제.
-- 인증 이벤트 SESSIONS_REVOKED 는 비밀번호 변경·재설정·전화번호 변경·탈퇴 때마다 한 줄 남는다(그때 살아 있는 세션이
-- 없어도 남고, 90일 보관한다). 세션 테이블(auth_session)로 찾으면 로그아웃 상태에서 재설정한 회원이 빠진다.
-- 전화번호만 바꾼 회원도 걸린다 — 과하게 잡는 쪽으로 틀린다(해제된 회원은 다시 연결하면 된다).
UPDATE user_social_account account
   SET deleted_at = NOW(), provider_user_id = NULL
 WHERE account.deleted_at IS NULL
   AND EXISTS (SELECT 1 FROM auth_event revoked
                WHERE revoked.user_id = account.user_id
                  AND revoked.event_type = 'SESSIONS_REVOKED'
                  AND revoked.created_at > account.created_at);

-- 관리자 계정에 남은 연결 해제. 관리자는 카카오로 로그인할 수 없어 남은 연결은 쓰이지 않는다.
-- 관리자 지정은 위 이벤트(SESSIONS_REVOKED)가 아니라 ADMIN_FORCE_LOGOUT 으로 남아 둘째 UPDATE 에 걸리지 않는다.
UPDATE user_social_account account
   SET deleted_at = NOW(), provider_user_id = NULL
  FROM users member
 WHERE member.id = account.user_id
   AND member.role = 'ADMIN'
   AND account.deleted_at IS NULL;
```

셋째 UPDATE 는 관리자 지정 때 연결을 해제하는 처리가 처음 나간 배포 뒤에도 한 번 실행한다 — 그 전에 지정된 관리자의 연결은 남아 있을 수 있다.

둘째 UPDATE 를 되돌린 동안의 변경으로만 좁히려면 EXISTS 안에 `AND revoked.created_at >= '<롤백 시각>'` 을 더한다 — 그 전의 비밀번호 변경·재설정·탈퇴는 새 이미지가 이미 해제했다. `<롤백 시각>` 은 아래 '로고 썸네일 롤백 뒤 정리' 절과 같이 이전 이미지 컨테이너의 기동 시각(UTC)이다(`auth_event.created_at` 도 naive `TIMESTAMP` 에 JVM `TZ=UTC` 벽시계로 기록된다).

되돌린 기간이 90일을 넘었으면 이벤트가 지워졌을 수 있다 — 그때는 연결을 모두 해제하고(`WHERE deleted_at IS NULL` 만 남긴다) 다시 연결하도록 안내한다.

되돌린 동안에는 프론트의 카카오 요청이 404 를 받는다. Vercel 값을 비우고 Redeploy 해 버튼을 내린다.

### AI 모집 초안 — 켜기·끄기

기본은 꺼져 있다. Cloudflare Workers AI 의 무료 할당(하루 10,000 뉴런)만 쓴다. **비용 0원은 결제수단이 없는 전용 계정이 보장한다** — 무료 할당을 넘으면 과금되지 않고 요청이 실패한다. 앱의 하루 상한(동아리 3회, 전체 45회)은 서버 메모리에만 있어 재기동하면 0부터 다시 세는 보조 장치다.

켜기 전에 Cloudflare 콘솔에서 확인한다.

- Workers AI 만 쓰는 전용 계정이고 플랜이 Workers Free 다.
- 결제수단이 등록돼 있지 않다.
- 이미지용 R2 계정도, 백업용 R2 계정도 아니다. 이미지용 계정은 기동할 때 걸러지지만 백업용 계정은 서버가 알 수 없어 걸러지지 않는다.
- API 토큰 권한은 그 계정의 Workers AI Read·Edit 둘뿐이다.

| 변수 | 값 |
|---|---|
| `AI_PROVIDER` | `workers-ai` |
| `WORKERS_AI_ACCOUNT_ID` | 전용 계정의 계정 ID(32자리 16진수) |
| `WORKERS_AI_API_TOKEN` | 위 권한의 API 토큰 |

- 값이 비거나 틀리면 기동은 하되 AI 기능(초안·추천)만 꺼지고 기동 로그에 `[AI] 설정 오류` ERROR 가 남는다.
- 켜는 순서는 서버 먼저다: 서버 `.env` 에 값을 넣고 재기동 → 기동 로그에 `[AI] 활성.` 이 찍힌 것을 본 뒤 → Vercel 운영 환경에 `NEXT_PUBLIC_AI_DRAFT_ENABLED=true` 를 넣고 Redeploy.
- 끄는 순서는 화면 먼저다: Vercel 값을 비우고 Redeploy → 서버 `AI_PROVIDER` 를 비우고 재기동(**동아리 추천도 함께 꺼진다** — 추천을 켜 두었으면 그 화면부터 끈다). 급하면 서버만 꺼도 된다 — 버튼을 누르면 "지금은 AI 초안을 쓸 수 없습니다." 가 뜬다.
- 켠 뒤 서버를 AI 초안이 없는 이전 이미지로 되돌리면 버튼이 404 를 받는다. 되돌리기 전에 Vercel 값을 비우고 Redeploy 한다.
- `[AI 초안] 호출 거절(HTTP 401·403·404)`(추천은 `[AI 추천]`) ERROR 는 토큰이 만료·폐기됐거나 Cloudflare 가 모델을 내리거나 유료 전용으로 바꾼 것이다. 기능만 실패하고 과금되지는 않는다. 모델은 0원 계산의 근거라 설정이 아니라 코드 상수다 — 바꾸려면 계산과 품질을 다시 확인하는 PR 이 필요하다.

### AI 동아리 추천 — 켜기·끄기

모집 초안과 같은 계정·값을 쓰고 스위치만 따로다. 하루 상한은 한 사람 3회, 전체 150회다. 무료 할당을 초안과 나눠 쓰므로 바닥나면 두 기능이 함께 멈춘다(과금은 없다). Cloudflare 문서에는 오전 9시(UTC 자정)에 다시 찬다고 되어 있지만 그 뒤에도 한동안 막혀 있을 때가 있다(2026-12-23 에는 오후 3시 18분에도 429·4006 이었고, 쓴 지 24시간쯤 지난 다음 날 새벽에는 풀려 있었다). 우리 설정 문제가 아니므로 기다린다.

- **켜기 전에 처리방침 개정이 시행돼 있어야 한다** — 학생이 직접 적은 글이 Cloudflare 로 나간다.
- 켜는 순서는 서버 먼저다: 서버 `.env` 에 `AI_RECOMMENDATION_ENABLED=true` 를 더하고 재기동 → 기동 로그에 `[AI] 활성. 동아리 추천 켜짐.` 이 찍힌 것을 본 뒤(`TRUE` 처럼 적으면 `꺼짐` 이다) → Vercel 운영 환경에 `NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED=true` 를 넣고 Redeploy.
- 끄는 순서는 화면 먼저다: Vercel 값을 비우고 Redeploy → 서버 값을 비우고 재기동. 급하면 서버만 꺼도 된다 — 화면에 "지금은 AI 추천을 쓸 수 없어요" 가 뜬다.
- 켠 뒤 서버를 AI 추천이 없는 이전 이미지로 되돌리면 추천이 405 를 받는다. 되돌리기 전에 Vercel 값을 비우고 Redeploy 한다.
- 종교를 드러낼 수 있는 글은 AI 로 보내지 않고 탐색의 종교 분류로 안내한다. 낱말 목록으로 가리므로, 새 종교 동아리를 등록하면 그 이름을 목록에 더하는 PR 이 필요하다.
- 재기동 뒤 첫 추천은 동아리 글을 다시 읽느라 몇 초 더 걸린다. 로그 `[AI 추천] 동아리 목록 갱신` 으로 확인한다.

### 내 동아리 일정·모집 마감 기록 — 롤백 때 (#1810·V141 이후 이미지에서 이전 이미지로 되돌릴 때)

학생 캘린더의 동아리 일정은 프론트(#1811)가 백엔드(#1810)의 `GET /api/v1/me/club-events` 하나로만 받는다. 이 API 가 없는 이전
백엔드 이미지로 되돌리면 로그인한 학생의 캘린더에서 동아리 일정이 빠지고 오류 배너('일부 일정을 불러오지 못했습니다.')가 뜬다(전체 행사·모집 마감 일정은 그대로).
**백엔드를 되돌릴 때는 Vercel 프론트를 #1811 이전 배포로 먼저 되돌린 뒤 백엔드를 되돌린다.** 이 묶음만 보면 프론트만 되돌려도 된다 — 이전 프론트가 쓰는
동아리별 일정 조회는 새 백엔드에도 그대로 있다. 다만 프론트를 #1855(지원서 답변 300자) 이전 배포로 되돌리는 것이면 프론트만 되돌리기는 금지다(아래 '지원서 답변 300자' 절). 프론트를 되돌린 뒤 다시 앞으로 낼 때는 아래 문단 끝의 Promote 안내를 따른다(되돌린 뒤에는 main 에 push 해도
프론트 새 배포가 운영 도메인에 자동으로 붙지 않는다 — 백엔드 배포는 그대로 자동이다).

같은 이유로 이 API 가 처음 실리는 릴리스는 프론트가 백엔드보다 먼저 뜬 동안 같은 증상이 난다. 백엔드 배포에는 승인 단계가 없어 main push 직후
프론트와 함께 자동으로 시작하므로 따로 누를 것은 없다 — 지난 세 릴리스(11/4·11/18·12/3)에서는 둘 다 push 뒤 2\~4분에 떴고, 프론트가 먼저 뜬 틈은
길어야 2분쯤이었다. 백엔드 배포가 실패하면 대개 이전 백엔드가 그대로라(교체 전에 멈추거나 헬스 게이트에서 자동 롤백된다) 증상이 이어지니
Deploy Backend 실행의 성공을 바로 확인한다. 실패·취소로 끝났으면 서버 상태와 re-run 해도 되는지를 [UPTIME.md](./UPTIME.md#caddy-롤백-증상별) 의
끝 줄 가르기로 가른다(취소·SSH 오류·제한 시간으로 끝났으면 끝 줄과 무관하게 그 절의 '상태를 모를 때'로 간다) — `이미지 배포는 성공, …` 으로 끝났으면 새 백엔드가 올라간 것이라 프론트를 되돌릴 일이 아니다.
이전 백엔드로 남았고 금방 다시 올릴 수 없으면 Vercel 프론트를 Instant Rollback 으로 릴리스 직전 배포로 되돌린다. 릴리스 프론트가 운영에 붙은 뒤에
누르고, 대화 상자에서 대상이 릴리스 직전 배포인지 확인한다. 되돌린 뒤에는 main 에 push 해도 새 배포가 운영 도메인에 자동으로 붙지 않는다.
백엔드를 다시 올린 다음 Vercel 프로젝트 개요의 운영 배포 칸 Manage 에서 빌드가 끝난(Ready) 가장 새 main 배포를 직접 Promote 한다 — 다시 push 하지
않았거나, 다시 push 한 커밋이 프론트를 건드리지 않아 Vercel 이 빌드를 건너뛰었으면(Canceled) 릴리스 배포가 대상이다.

V141(`recruitment.closed_via`·`closed_by`, #1812)은 비워 둘 수 있는 두 칸만 더한다. 이전 이미지는 두 칸을 모르는 채 그대로 부팅하고
(Flyway 는 코드에 없는 더 높은 버전을 기본 설정으로 무시하고, `ddl-auto: validate` 는 매핑에 없는 칸을 보지 않는다) 모집 등록·마감도
그대로 된다. 롤백 동안 닫힌 모집은 두 칸이 비어 화면에 마감 경로가 표시되지 않는다 — 지난 기록은 소급하지 않으므로 다시 올린 뒤 할 일은
없다. 이전 백엔드에는 운영진 마감 경로 조회와 총동연 상세의 두 필드가 없어, 새 프론트에서는 경로 문구만 빠진다(오류 화면은 없다).
마감 경로 값을 새로 늘리는 릴리스는 롤백이 위험하다 — 새 값을 쓴 뒤 그 값을 모르는 이미지로 되돌리면 그 모집을 읽을 때 오류가 난다.
값을 늘릴 때는 상수만 더한(쓰는 코드 없는) 릴리스를 먼저 내고 다음 릴리스에서 쓴다(`RecruitmentClosedVia` 설명).

### 지원서 답변 300자 — 롤백 때 (#1855 이후 이미지·프론트에서 #1855 이전으로 되돌릴 때)

#1855 부터 주관식 답변 상한이 화면·서버 모두 300자다(그 전은 2000자). 마이그레이션은 없다. 아래 금지는 되돌리는 대상이 #1855 이전일 때만이다 —
#1855 이후 배포끼리 되돌릴 때는 해당하지 않는다.
- **프론트만 되돌리기(Vercel Instant Rollback 포함)는 금지다.** 화면 2000·서버 300 이 어긋나, 301~2000자 답의 임시저장이 400 을 받아
  '잠시 후 다시 시도해주세요'가 뜨고(틀린 안내) 떠날 때 저장은 조용히 실패한다. 제출도 400 으로 거절되고 확인 창에
  `…: 답변은 300자 이하여야 합니다.` 처럼 필드 경로가 섞인 문구가 뜬다. 프론트를 다시 올릴 때까지 이어진다.
- **백엔드만 되돌리기**: 이 묶음만 보면 서버 상한이 넓어질 뿐이지만, #1810 이전 이미지로 되돌리는 것이면 위 '내 동아리 일정' 절 때문에 금지다.
- **함께 되돌리기**: 안전하다. 순서는 위 '내 동아리 일정' 절대로 **프론트를 먼저, 바로 이어서 백엔드**다(그 사이는 위 증상이 난다).
  직전 릴리스 이미지가 V140 이전이면 다시 올리기 전에 위 V140 절차도 따른다.
- **다시 앞으로 낼 때**: 백엔드를 먼저 릴리스 이미지로 올리고(`BACKEND_IMAGE` 를 되돌리거나 릴리스의 Deploy Backend 실행을 re-run), 바로 이어서 Vercel 운영 배포 칸
  Manage 에서 위 '내 동아리 일정' 절과 같은 대상(빌드가 끝난 가장 새 main 배포 — 되돌림 PR 을 냈으면 그 배포)을 Promote 한다(그 사이도 위 증상이 난다).
  둘 다 되돌린 동안은 상한이 2000 이라 지원자가 301~2000자 임시저장본을 만들 수 있다 — 다시 올리기 직전과
  백엔드 배포 직후에 #1855 PR 본문의 게이트 SQL 1번(아직 받는 모집 — 시작 전 포함 — 의 300자 넘는 임시저장본)을 돌려, 0 이 아니면 그 지원자가 '줄여 달라'는 안내를 보게 됨을 알고 낸다.
- 배포 직후 열려 있던 옛 탭은 새로고침 전까지 같은 증상을 보인다(되돌릴 일 아님).

### 동아리 등록 신청 — 롤백 때 (V142 이후 이미지·프론트에서 이전으로 되돌릴 때)

V142(`club_registration`)는 새 테이블만 만들어 옛 이미지도 그대로 뜬다. V143(명단 열람 기록)은 허용 값 하나를 더할 뿐이고, 옛 이미지의 조회는 아는 종류만 골라 읽어 영향이 없으므로 그대로 둔다. V144(종교 동아리 별도 동의 기록)도 기본값이 있는 칸 하나를 더할 뿐이라 그대로 둔다.
알림 종류 3개는 다르다 — #1873 이 없는 이미지(2026-12-14 릴리스 `fb9b01a23` 포함)로 되돌리면 등록 신청 알림을 받은 총동연·신청자의 **알림 목록이 오류**가 난다.
백엔드를 되돌린 직후 운영 DB 에서 아래 SQL 로 그 알림을 지운다(알림만 사라지고 신청 자료는 남는다). #1873 이 든 이미지로 되돌리면 지우지 않는다.

```sql
DELETE FROM notification WHERE type LIKE 'CLUB\_REGISTRATION%' RETURNING id, type;
```

- **순서**: 프론트를 먼저, 바로 이어서 백엔드(신청 화면이 없는 API 는 무해하고, API 없는 화면은 404 다).
- **되돌린 동안**:
  - 명단 파기 잡이 멈춘다 — 하루를 넘기면 [PRIVACY-REQUESTS.md](./PRIVACY-REQUESTS.md) '3. 롤백 때' 의 낡은 심사 시각 비우기 SQL 과 수동 파기 SQL 을 그 순서로 매일 돌린다.
  - 총동연 목록에서 학생 신청을 신청 자료 없이 바로 승인할 수 있다 — 되돌린 동안은 승인·반려를 미루도록 총동연에 알린다.
  - 승인 대기 학생 신청자의 탈퇴가 다시 막힌다(옛 회장 검사) — 되돌린 동안만이라 받아들인다.
  - 시설 예약이 일부 막힐 수 있다 — 옛 이미지는 승인 대기·반려 동아리의 이름까지 이름 충돌로 센다. 운영 중인 동아리와 끝의 괄호·띄어쓰기·대소문자만 다른 이름('밴드부'와 '밴드부(중앙)' 등)의 신청이 남아 있는지 총동연 목록의 승인 대기·반려 동아리에서 찾는다(신청을 반려해도 풀리지 않는다). 겹치면 그 동아리 예약은 이렇게 처리한다:
    - 이미 승인한 예약: 자동 확정되지 않으니, 학교에 반영된 것을 확인하고 '수동 확정'한다. 자동 확정은 이번 달과 다음 달 예약만 보므로, 달을 넘겨 남은 예약은 다시 올린 뒤에도 수동 확정한다.
    - 학교에 아직 반영되지 않은 신청: 평소대로 승인한다(미루면 학교 제출이 늦어진다).
    - 학교가 먼저 반영해 승인이 409 로 막히는 신청: 거절하지 말고 다시 올릴 때까지 둔다.
    - 겹친 동아리가 '기본 확보 시간 대상'이면 그 확보 시간이 다른 동아리의 신청·승인까지 막는다 — 다시 올리면 풀린다.
  - 되돌린 동안 승인·반려된 신청은 신청자에게 승인·반려 알림이 가지 않는다. 다시 올린 뒤 심사 시각 채우기 SQL 로 채워도 알림은 만들어지지 않는다(받아들인다 — 필요하면 총동연이 따로 알린다).
- **다시 앞으로 낼 때**: 백엔드를 먼저 올리고 바로 아래 '다시 올린 직후'의 SQL 두 개를 돌린 뒤, Vercel 프로젝트 개요의 운영 배포 칸 Manage 에서 빌드가 끝난(Ready) 가장 새 main 배포를 직접 Promote 한다 — 되돌린 뒤에는 main 에 push 해도 프론트 새 배포가 운영 도메인에 붙지 않는다(대상을 고르는 법은 위 '내 동아리 일정·모집 마감 기록 — 롤백 때' 절과 같다).
- **다시 올린 직후**: 첫 04:45 KST 잡 실행 전에 [PRIVACY-REQUESTS.md](./PRIVACY-REQUESTS.md) '3. 롤백 때' 의 낡은 심사 시각 비우기 SQL, 이어서 심사 시각 채우기 SQL 을 한 번씩 돌린다(반려 뒤 다시 대기가 된 신청에 남은 옛 반려 시각을 지워 다시 심사된 날부터 45일을 세게, 되돌린 동안 승인·반려된 신청이 파기 대상에 들게).
- **이 기능이 처음 나가는 배포 때**: Deploy Backend 성공을 바로 확인한다. 백엔드가 자동 롤백돼 못 올리면 프론트도 되돌린다(옛 백엔드 + 새 프론트면 진입점은 보이는데 신청 화면이 열리지 않는다).

### 공개 행사 — 롤백 때 (V146 이후 이미지·프론트에서 이전으로 되돌릴 때)

V146 은 `club_event` 에 기본값이 있거나 비워 둘 수 있는 칸을, 그리고 새 표(`club_promotion_admin_action`)를 더할 뿐이라 옛 이미지도 그대로 뜬다. 지울 데이터는 없다.

- **순서**: 프론트를 먼저, 바로 이어서 백엔드. 옛 백엔드에는 공개 행사 API 가 없어 비로그인 요청에 401 을 주고, 새 화면에서 공개를 켜고 저장하면 **오류 없이 부원 일정으로만** 저장된다.
- **되돌린 동안**: 공개 행사는 밖에서 보이지 않는다. 공개 설정·포스터·총동연이 내린 표시는 DB 에 남아 다시 올리면 그대로 돌아온다. 옛 이미지의 홈 활동 피드는 부원 전용 일정의 등록(동아리 이름과 시각)도 싣는다 — 되돌린 동안만이라 받아들인다. 옛 이미지는 포스터를 몰라, 이때 지운 행사나 폐쇄한 동아리의 포스터 파일은 스토리지에 남는다(받아들인다).
- **다시 앞으로 낼 때**: 백엔드를 먼저 올리고 Vercel 운영 배포 칸 Manage 에서 새 배포를 직접 Promote 한다(대상을 고르는 법은 위 '내 동아리 일정·모집 마감 기록 — 롤백 때' 절과 같다). 옛 이미지는 공개 규칙을 몰라 공개 행사의 장소·설명을 비운 수정도 받는다. 올린 직후 아래 SQL 로 찾아, 나오면 그 동아리 운영진에게 채워 달라고 한다.

```sql
SELECT id, club_id, title FROM club_event
 WHERE is_public AND deleted_at IS NULL AND (location IS NULL OR description IS NULL);
```

- **이 기능이 처음 나가는 배포 때**: Deploy Backend 성공을 바로 확인한다. 백엔드가 자동 롤백돼 못 올리면 프론트도 되돌린다.

### 회비 매칭 내역 — 롤백 때 보이는 것 (#1923 이후 이미지에서 이전 이미지로 되돌릴 때)

운영진 회비 '거래' 탭의 매칭 내역은 프론트(#1924)가 자동 매칭과 수동 매칭을 한 번에 요청하고, 백엔드(#1923)가 둘을 한 목록으로 준다. 이전 백엔드는 상태를 하나만
받아 **앞의 자동 매칭만 돌려준다 — 오류 없이 수동 매칭이 목록과 건수에서 빠진다.** 조회만 그렇고 납부·매칭 기록은 그대로다. 백엔드를 되돌릴 때
프론트를 릴리스 직전 배포(#1924 가 없는 배포)로 먼저 되돌리면 이 증상도 없다. 백엔드만 되돌린 상태라면 운영진에게 매칭 내역이 덜 보인다고 알리고,
새 이미지를 다시 올리면 따로 할 일 없이 돌아온다. 프론트가 먼저 뜬 릴리스 직후에도 백엔드가 뜰 때까지 같다.

### 운영 중단 동아리 미결 정리 — 롤백 때 보이는 것 (V138 이후 이미지에서 이전 이미지로 되돌릴 때)

총동연의 '남은 미결 정리'(백엔드 #1602, 동아리 목록 버튼 #1607)와 지원자 화면의 '선발 종료'(응답 칸 #1605, 지원자 화면 #1611)는 V138
이후 백엔드 이미지와 그 위의 프론트가 함께 있을 때만 동작한다. 백엔드를 이전 이미지로 되돌리면 정리 버튼이 사라지고, 이미 정리된 지원자는 '최종 불합격'으로 보인다(새 프론트는
응답에 키가 없으면 '최종 불합격'을 유지한다). 표시 칸(`application.ended_by_club_deactivation`)은 DB 에 남고 이전 이미지는 이 칸을
모른 채 지원서를 고쳐 써도 값을 지우지 않으므로, 새 이미지를 다시 올리면 따로 할 일 없이 '선발 종료'로 돌아온다. 프론트만 되돌려도
정리된 지원자는 '최종 불합격'으로 보인다 — 이전 프론트는 이 키를 읽지 않는다. 값은 DB 에 남아 프론트를 다시 올리면 '선발 종료'로 돌아온다.

- 백엔드만 되돌리면 총동연 홈의 '운영 중단 미결' 칸과 대기열 행이 빠져 일곱 칸이 되고, 동아리 목록 '미결 정리 필요' 탭은 운영 중단 동아리
  전부를 건수·버튼 없이 보여 준다(이전 백엔드는 이 필터를 무시한다). 1e5f9c939(2026-10-21) 이미지로 되돌리면 처리 대기 추이·자동 작업
  카드는 API 가 없어 그 카드만 오류 안내를 보인다. 추이의 일별 기록은 롤백 동안 쌓이지 않는다 — 새 이미지는 놓친 날을 기동 때 채우지
  않으므로 다시 올려도 그 날짜들은 '기록 없음'으로 남는다. 1e5f9c939 이미지는 자동 작업 실행 기록을 남기지 않는다 — 그래서 다시 올린
  뒤, 롤백하는 동안 예정 시각이 지난 매일 잡은 그 시각 2시간 뒤부터 다음 실행까지 '늦음'으로 보인다(판정은 마지막 기록 뒤 26시간이고,
  리마인더·문의 파기는 이전 이미지가 실제로 돌렸어도 같다). 롤백 길이와는 상관없어서 두 시간짜리 롤백도 00:40 을 걸치면 자동 마감이 02:40
  부터 다음 날 00:40 까지 '늦음'이다. 10분 잡 둘은 마지막 기록 뒤 30분이 지나면 '늦음'이고 마지막 기록은 롤백보다 최대 10분 앞설 수 있어서, 롤백이 20분을 넘겼다면
  다시 올린 뒤 첫 실행(최대 10분)까지 '늦음'일 수 있다(30분을 넘겼다면 반드시).
- 총동연 홈 칸 PR(#1610)만 되돌리면 홈 합계가 칸 합보다 정리할 운영 중단 동아리 수만큼 크게 보인다 — 데이터에는 영향이 없다.
- 지원자 화면(#1611)만 되돌리면 총동연 정리 확인 창은 "지원자에게는 '동아리 운영 중단으로 선발이 끝났어요'로 보여요"라고 안내하는데
  지원자는 '최종 불합격'을 본다 — 다시 올릴 때까지 총동연에 정리를 보류하도록 안내한다. 되돌릴 때는 #1611 커밋 전체가 아니라
  `frontend/` 파일만 되돌린다 — 같은 커밋에 이 런북 절이 들어 있다.
- 이 묶음만 문제면 Vercel Instant Rollback(직전 운영 배포로 되돌리기) 대신 되돌림 PR 로 고친다 — 직전 운영 배포로 돌아가면 그 사이에
  들어간 보안 수정까지 함께 빠진다. 되돌림 PR 의 운영 반영은 주기 밖 develop→main 릴리스가 필요하고, 그때 develop 에 쌓인 다른
  변경도 함께 나간다.
- 운영에서 정리 API 를 시험 삼아 누르지 않는다 — 되돌릴 수 없고 지원자에게 알림도 가지 않는다. 배포 직후에는 지원서가 1건 이상인
  학생 계정으로 내 지원 응답에 `endedByClubDeactivation` 키가 있는지, 읽기 전용
  `SELECT count(*) FROM application WHERE ended_by_club_deactivation;` 가 0 인지, 총동연 홈 '운영 중단 미결' 칸이 릴리스 전 운영 DB
  사전 조회 건수와 같은지만 본다.

### 로고 썸네일 롤백 뒤 정리 (V133 이후 이미지에서 이전 이미지로 되돌렸다가 다시 올릴 때)

배포 워크플로가 헬스 실패로 직전 이미지에 자동 롤백한 경우도 같다 — 그 뒤 다시 배포하기 전에 아래를 그대로 따른다(대상이 없으면 0건으로
끝난다). 직전 이미지가 V133 이전일 때만 해당한다 — V133 이후 이미지끼리 되돌렸다면 돌려도 썸네일을 한 번 더 만들 뿐이다.

이전 이미지는 `club.logo_thumbnail_url` 을 모르므로, 롤백 기간에 로고를 바꾼 동아리는 옛 로고의 썸네일이 새 로고 옆에 그대로
남는다. 백필은 썸네일이 비어 있는 동아리만 집고 **기동 때 한 번만** 돌므로, 새 이미지를 다시 기동하기 **전에** 아래 SQL 을
실행한다(이미 기동했으면 실행한 뒤 백엔드를 한 번 더 재기동한다). `<롤백 시각>` 은 이전 이미지 컨테이너의 기동 시각(UTC,
`docker compose logs backend` 의 `Started DuingApplication` 줄)이다 — `club.updated_at` 은 naive `TIMESTAMP` 에 JVM `TZ=UTC`
벽시계로 기록되므로 로그 시각(`2026-10-20T13:05:00.123Z` 꼴)을 그대로 넣는다(naive 열과 비교하는 문자열의 `Z` 는 무시돼 세션
TimeZone 과 상관없이 UTC 벽시계로 비교된다). 끝 시각은 두지 않는다 — 재배포 뒤에 다시 수정된 동아리도 대상에 들지만 썸네일을 한 번
더 만들 뿐이다. 1) 을 먼저 — 비우기만 하면 썸네일의 추적 행이 ACTIVE 고아로 남아 파기 잡이 지우지 않는다. 1)·2) 의 대상 조건(살아
있고 썸네일이 있고 롤백 시각 뒤에 수정된 동아리)은 같다. 3) 은 시각 조건이 없다 — 이전 이미지의 폐쇄는 썸네일을 해제하지 않고 새
이미지의 폐쇄는 늘 해제하므로, 폐쇄된 동아리의 썸네일 추적 행이 ACTIVE 로 남아 있으면 롤백 기간의 폐쇄다.

```sql
-- 1) 비울 썸네일의 추적 행을 RELEASED 로 내린다. 원본 URL 을 그대로 쓴 썸네일(따로 추적 행이 없다)만 뺀다 —
--    IS DISTINCT FROM 이라 옛 코드로 로고를 비운(logo_url IS NULL) 동아리도 빠지지 않는다(<> 는 NULL 로 평가돼 건너뛴다).
UPDATE uploaded_object SET status = 'RELEASED', released_at = NOW()
 WHERE status = 'ACTIVE' AND purpose = 'LOGO'
   AND storage_key IN (SELECT substring(logo_thumbnail_url from '[^/]+/[^/]+/[^/]+$') FROM club
                        WHERE deleted_at IS NULL AND logo_thumbnail_url IS NOT NULL
                          AND updated_at >= '<롤백 시각>'
                          AND logo_thumbnail_url IS DISTINCT FROM logo_url);
-- 2) 같은 동아리의 썸네일을 비운다 — 재기동 뒤 백필이 다시 만든다(시작 로그 `[로고 썸네일 백필] 시작 — 대상 N` 에서 N 이 비운 건수 이상인지 본다).
UPDATE club SET logo_thumbnail_url = NULL
 WHERE deleted_at IS NULL AND logo_thumbnail_url IS NOT NULL
   AND updated_at >= '<롤백 시각>';
-- 3) 롤백 기간에 폐쇄된 동아리의 썸네일 추적 행을 RELEASED 로 내린다(원본 URL 을 그대로 쓴 썸네일은 폐쇄의 로고 해제가 다뤘다).
UPDATE uploaded_object SET status = 'RELEASED', released_at = NOW()
 WHERE status = 'ACTIVE' AND purpose = 'LOGO'
   AND storage_key IN (SELECT substring(logo_thumbnail_url from '[^/]+/[^/]+/[^/]+$') FROM club
                        WHERE deleted_at IS NOT NULL AND logo_thumbnail_url IS NOT NULL
                          AND logo_thumbnail_url IS DISTINCT FROM logo_url);
```

### 기간 종료 자동 마감 되돌리기 (매일 00:40 잡이 잘못 닫은 모집을 다시 열 때)

`RecruitmentAutoCloseJob` 이 닫은 모집을 OPEN 으로 되돌린다. 아래 순서를 그대로 따른다 — 컨테이너를 다시 만들면(2) 의 `up -d`)
그 전 로그가 사라지고, 플래그를 끄지 않고 되돌리면 다음 00:40 에 같은 모집이 다시 닫힌다.

1) 대상 확보 — DB 에서 그날 잡이 닫은 모집을 뽑는다. `recruitment.closed_at` 은 seoul 벽시계(TIMEZONE.md)라 KST 날짜·시각을
그대로 넣는다. 같은 1분 안에 손으로 닫은 모집이 섞일 수 있으니, 컨테이너를 다시 만들기 **전에** 잡 로그의 id 목록도 떠 두고 대조한다
(로그 시각은 JVM `TZ=UTC` 라 KST 00:40 이 전날 15:40 으로 찍힌다).

```sql
SELECT id, club_id FROM recruitment
 WHERE status = 'CLOSED' AND deleted_at IS NULL
   AND closed_at >= '<날짜> 00:40' AND closed_at < '<날짜> 00:41';
```

```bash
docker compose logs backend | grep 'closed ids'   # RecruitmentAutoCloseJob closed ids=[…]
```

운영진이 열어 두길 원하는 모집이 한두 건뿐이면 1)·3)·4) 로 되돌린 뒤 그 운영진에게 종료일을 연장하게 하는 것으로 충분하다
(플래그는 그대로 둔다 — 종료일이 연장되면 다음 00:40 에 다시 닫히지 않는다). 다음 00:40 전에 연장되지 않으면 또 닫힌다.

2) 플래그 끄기 — 잡 자체가 잘못 닫았을 때. `deploy/.env` 에 `DUING_RECRUITMENT_AUTO_CLOSE_ENABLED=false` 를 넣고
`docker compose up -d` 로 반영한다(컨테이너를 다시 만들어 수십 초 동안 API 가 끊긴다). 원인을 고친 이미지를 배포한 뒤 줄을 지워
다시 켠다. 되돌린 모집이 여전히 조건을 만족하면 다시 켠 다음 00:40 에 또 닫히므로, 다시 켜기 전에 운영진이 종료일을 연장하게 한다.
플래그를 오래 끄거나 백엔드만 롤백하면 운영진 화면의 기간 종료 안내(자동 마감 문장)가 사실과 달라진다. 그때는 프론트 안내 문구(`recruitmentExpiredOpenNotice` 의 고정 문장, 접수 마감 확인창 `StopIntakeConfirmDescription` 의 자동 마감 문장)도 PR 로 되돌린다 — 운영 반영에는 develop→main 릴리스가 필요하다(위 '운영 중단 동아리 미결 정리' 절). Vercel Instant Rollback 은 쓰지 않는다(그 사이에 들어간 다른 변경까지 함께 빠진다).
플래그를 끈 동안에는 서버가 자동 마감 전망을 내려 주지 않는다 — 총동연 모집 목록은 기간이 끝난 OPEN 모집 전부에 '운영 개입 필요'를
다시 붙이고, 운영진 안내는 옛 고정 문장으로 돌아간다('자동 마감 예정'·날짜 안내가 거짓이 되지 않게, #1572·#1583).

3) 되돌리기 SQL — `<id 목록>` 에 1) 의 id 를 넣는다. 동아리당 OPEN 모집은 1건만 허용되므로(V38 `uk_recruitment_club_active`)
그 사이 같은 동아리에 새 모집이 열렸으면 건너뛰고, 그 사이 삭제된 모집은 되살리지 않는다. 바뀐 건수가 1) 보다 적으면 빠진 id 를 확인한다.

```sql
UPDATE recruitment SET status = 'OPEN', closed_at = NULL
 WHERE id IN (<id 목록>) AND status = 'CLOSED' AND deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM recruitment o
                    WHERE o.club_id = recruitment.club_id AND o.status = 'OPEN' AND o.deleted_at IS NULL);
```

4) 공개 상세 재검증 — SQL 은 상세 재생성 트리거를 부르지 않으므로 되돌린 동아리의 상세(`/clubs/<club_id>`, 7일 캐시)를 직접 다시
만든다(탐색 목록 `/clubs` 는 정각 재생성이 반영한다). 이 경로는 서버 고정 IP 밖에서 403 이라(위 Vercel `REVALIDATE_SECRET` 설명)
**서버에서** `deploy/` 디렉터리에서 보낸다. `paths` 는 한 번에 10개까지이고, 200 이면 성공이다(401·502 등은 MONITORING.md
`런북 — 프론트 재생성 트리거 연속 실패` 의 사유 표).

```bash
DUING_FRONTEND_REVALIDATE_SECRET=$(sed -n 's/^DUING_FRONTEND_REVALIDATE_SECRET=//p' .env)
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://duings.com/api/internal/revalidate \
  -H "Authorization: Bearer $DUING_FRONTEND_REVALIDATE_SECRET" -H 'Content-Type: application/json' \
  -d '{"paths":["/clubs/<club_id>"]}'
```
