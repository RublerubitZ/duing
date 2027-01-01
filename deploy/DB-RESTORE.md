# DB 백업 · 복원 (Supabase prod → R2)

운영 DB 는 Supabase prod 한 곳이다. GitHub Actions 가 매일 논리 백업을 떠서 Cloudflare R2 에 올리고,
복원은 받아온 덤프를 `psql` 로 되먹이는 방식이다. 백엔드 배포·롤백은 [`README.md`](./README.md),
장애 감지·1차 분류는 [`UPTIME.md`](./UPTIME.md) 를 참조한다.

> **복원 전에 반드시 읽을 것**: 이 DB 에는 재실행하면 데이터를 망가뜨리는 **비멱등 마이그레이션**(V112·V113)이
> 적용돼 있다. 스냅샷 시점에 따라 조치가 갈리므로 맨 아래 **부록 A** 를 먼저 확인한다.

## 목표 (RTO/RPO)

2026-07-24 승인 수치다(#749 에서 옮김 — 리허설 주기만 2026-12 에 분기 1회 수동에서 월 1회 자동으로 바꿨다). 아래 백업 주기·복원
리허설과 맞물려 있으니 한쪽을 바꾸면 이 표도 같이 고친다.

| 항목 | 목표 | 근거 |
|---|---|---|
| **RPO** (허용 데이터 손실) | **최대 24시간** | 일일 백업 주기(04:15 KST)에 맞춘 목표다. 지원서·회비 데이터 특성상 수용 가능하다고 판단. 실제 스냅샷 간격은 이보다 길 때가 잦다(표 아래) |
| **RTO** (허용 복구 시간) | **최대 4시간** | 2026-07-17 로컬 바닐라 PG 복원 실측(수십 분)에 새 프로젝트 생성·연결 전환·검증 시간을 더한 여유치 |
| 리허설 주기 | **월 1회(자동)** | `restore-rehearsal.yml` 이 매월 1일(예약 12:30 KST) 가장 최근 스냅샷으로 돈다(바닐라 PG 경로 — Supabase→Supabase 경로는 아직 미검증, 아래 리허설 절). 스키마를 크게 바꾸는 마이그레이션 뒤에는 수동으로 1회 추가 |
| 책임자 | 운영 계정 보유자(현재 1인 운영) | Supabase·R2·GitHub Secrets 접근 권한이 필요하다 |

- 실제 스냅샷 간격은 24시간을 넘는 날이 잦다 — GitHub 예약 실행이 날마다 다른 시각에 늦게 돌기 때문이다([MONITORING.md](./MONITORING.md) 의 백업 경고 절). 2026-07-17\~12-13 성공 실행 153건(예약·수동, 시작 시각 기준)의 간격 152개 중 63개가 24시간을 넘었다(40개는 1시간 안쪽 초과, 25시간 초과 23개, 30시간 초과 5개 — 이 5개 중 3개는 실패가 낀 간격). 실패 없이 늦기만 한 날의 최대는 31.6시간(11-30 10:20 → 12-01 17:57 시작)이었다.
- 백업이 실패한 날이 끼면 그만큼 더 벌어진다(하루 실패 47.6시간, 11-06\~11-09 나흘 연속 실패 124.1시간). 실패는 Slack 알림과 09:00 일간 요약의 백업 경고가 잡는다(하루 누락을 놓치는 경우는 아래 표의 '실패 대응').
- 사고 때 실제로 잃는 범위는 마지막 성공 스냅샷부터다. 목표를 실측에 맞출지 예약 횟수를 늘릴지는 아직 정하지 않았다.
- RPO 를 분 단위로 줄여야 할 때(결제·실시간 데이터 도입 등)는 Supabase PITR(7일 보존 기준 월 약 $100, 2026-07 시점)을 다시 검토한다.

## 백업 파이프라인

`.github/workflows/backup.yml` — `schedule` + `workflow_dispatch`.

| 항목 | 값 |
|---|---|
| 주기 | cron `15 19 * * *` (UTC) = **매일 04:15 KST** |
| 도구 | Supabase CLI(공식 릴리스 tarball 직접 설치 — 워크플로에 고정한 sha256(`SUPABASE_CLI_SHA256`)으로 대조, `SUPABASE_CLI_VERSION` `2.117.0` 핀 — 올릴 때 해시도 함께 바꾸고 수동 실행으로 확인) |
| 산출물 | `roles.sql`(`--role-only`) · `schema.sql`(기본) · `data.sql`(`--data-only --use-copy`, storage 벡터 테이블 2개 제외) — 전부 gzip |
| 검증 | `gzip -t` 무결성 + `data.sql.gz` 가 10KB 이하이면 **잡 실패**(빈 덤프 방지) |
| 업로드 | `s3://$R2_BUCKET/YYYY/MM/DD/` — 날짜는 **KST 기준**(`TZ=Asia/Seoul date`) |
| 기록 | 업로드에 성공하면 `Record backup success` 스텝이 `public.scheduled_job_run` 의 `DB_BACKUP` 줄을 덮어쓴다 — 백엔드 09:00 일간 Slack 요약이 이 시각으로 '마지막 백업 성공'을 싣는다([MONITORING.md](./MONITORING.md)). 기록 실패는 백업 결과를 바꾸지 않는다(경고 주석만) |
| 시크릿 | `SUPABASE_DB_URL`(Session Pooler 문자열) · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` · `R2_BUCKET` · `R2_ENDPOINT` |
| 실패 대응 | 스텝이 실패하면 Slack 으로 통지된다(`Notify Slack (backup failure)` 스텝). 잡이 시작조차 못 한 날(계정 잠금·예약 누락·워크플로 비활성)은 이 알림도 돌지 않는다 — 그때는 09:00 일간 요약의 백업 경고가 잡는다(이틀 이상 공백은 반드시, 하루 누락은 다음 날 실행이 09:00 뒤에 끝나거나 전날 실행이 03:00 전에 끝났을 때만). RPO 목표가 24시간인데 하루가 빠지면 간격이 이틀 가까이로 벌어지므로 **알게 된 당일** `gh workflow run backup.yml` 로 재실행한다 |
| 권한 | `permissions: {}`(GITHUB_TOKEN 미사용) |

- `SUPABASE_DB_URL` 은 **Session Pooler** 주소를 쓴다. Supabase Direct 연결은 IPv6 이고 GitHub 러너는
  IPv4 전용이라 접속 자체가 되지 않는다.
- R2 는 AWS CLI v2.23+ 의 기본 체크섬을 거부하므로 업로드·다운로드 양쪽에서
  `AWS_REQUEST_CHECKSUM_CALCULATION=when_required` / `AWS_RESPONSE_CHECKSUM_VALIDATION=when_required` 가 필요하다.
- 보관 기간은 R2 버킷의 라이프사이클 규칙에 달려 있다(레포가 아니라 Cloudflare 콘솔 설정 — 오래된 스냅샷이
  필요하면 남아 있는지부터 확인한다).

**수동 백업**은 파괴적 마이그레이션(컬럼 DROP, 백필)이 포함된 릴리스 직전의 표준 절차다.

```bash
gh workflow run backup.yml            # Actions → Database Backup → Run workflow 와 동일
gh run watch                          # 성공 확인 후 릴리스 진행
```

스냅샷은 KST 날짜 폴더에 같은 파일 이름으로 올라간다 — 같은 날(KST) 뒤에 도는 실행은 예약·수동 모두 그날 폴더를 덮어쓴다(앞선 날짜 폴더는 건드리지 않는다).
그날 예약 실행이 아직 돌지 않았다면 수동 백업도 그렇게 덮인다.
마이그레이션 전 스냅샷을 남겨야 하면(되돌릴 수 없는 마이그레이션) 릴리스 전에 내려받아 둔다(아래 '표준 복원 절차'의 2번).
내려받은 덤프는 운영 데이터 전체이니 릴리스가 안정되면 지운다.

## 복원 리허설 (`restore-rehearsal.yml`)

"백업이 있다" 와 "백업이 복원된다" 는 다른 문장이다. `.github/workflows/restore-rehearsal.yml` 은 R2 의 스냅샷을
잡 안의 **바닐라 `postgres:17` 컨테이너**(다이제스트 고정 — 지금 17.12, 운영 DB 의 마이너 버전 이상으로 맞춘다)에 실제로 되먹여 아래를 판정한다. 매월 1일 12:30 KST(cron `30 3 1 * *` UTC) 예약으로
가장 최근 스냅샷에 자동 실행되고(GitHub 지연으로 실제 시작은 몇 시간에서 하루 가까이 늦을 수 있다), 아래 명령으로 직접 돌릴
수도 있다. 외부 DB 는 건드리지 않는다(SUPABASE_DB_URL 미사용, R2 시크릿 4종은 백업과 같은 키 — 쓰기 권한 포함. 읽기 전용
토큰 분리는 운영자 작업으로 남음).

```bash
gh workflow run restore-rehearsal.yml                          # 가장 최근 스냅샷
gh workflow run restore-rehearsal.yml -f snapshot=2026/09/24   # 특정 폴더(KST)
```

| 판정 | 기준 |
|---|---|
| 덤프 완전성 | roles/schema/data 3파일 존재 + `gzip -t` |
| schema | 허용 오류(바닐라에 없는 `supabase_vault` 확장, `supabase_realtime` publication) **외** ERROR 가 하나라도 있으면 실패 |
| data | §3 조합 그대로(`--single-transaction` · `ON_ERROR_STOP=1` · `session_replication_role = replica`) 끝까지 적용 |
| 정합 | `flyway_schema_history` 최신 행 `success` · **모든 public 테이블의 COPY 행수 = 복원 후 `count(*)`** · `users`·`club` 0건이면 실패 |

결과는 실행 요약(Job Summary)에 표로 남는다. **2026-09-24 첫 실행 실측**: 스냅샷 `2026/09/24`(data 4.4MB) → flyway v132,
public 테이블 69개 행수 전부 일치, users 780 · club 173 · recruitment 124 · application 540. 실행 로그는 공개이므로
psql 출력은 ERROR 줄만 값 마스킹해 내보내고 서버 로그의 ERROR 도 꺼 둔다(COPY 실패 시 행 원문이 CONTEXT 로 찍히는 경로 차단).

실패하거나 취소되면 Slack 으로 통지된다(`Notify Slack (rehearsal failure)` 스텝 — 백업 실패 알림과 같은 채널). 예약 실행이
시작조차 못 한 달(계정 잠금·예약 누락·워크플로 비활성)은 이 알림도 돌지 않는다 — 3일이 지나면
`gh run list --workflow restore-rehearsal.yml --limit 3` 으로 그달 실행이 success 인지 본다.

실패 알림을 받으면 실행 로그에서 실패한 스텝부터 본다. 수동 실행이고 스냅샷(`Select snapshot` 스텝 로그의 `스냅샷:` 줄)이
`1999/01/01` 인 실패는 Slack 웹훅 확인용이라 장애가 아니다([MONITORING.md](./MONITORING.md) 의 'Slack 알림이 안 올 때' 4번).

- `Select snapshot`·`Download snapshot` — R2 자격·주소와 그날 백업 실행(`gh run list --workflow backup.yml --limit 3`)을 확인한다.
  세 파일 중 하나가 없거나 `gzip -t` 가 실패하면 그날 업로드가 불완전한 것이니 백업을 다시 돌린다.
- `Apply schema (tolerant)` — 로그의 '허용 목록 밖 오류'가 바닐라 PG 에 없는 Supabase 전용 객체 때문인지 본다. 로그에는 객체 이름이
  가려져 있으니 스냅샷을 내려받아 아래 §4 대로 로컬에서 확인한다. 그렇다면 워크플로의 허용 패턴에 넣고, 아니면 덤프 문제로 다룬다.
  오류가 `unrecognized parameter "…"` 뿐이면 컨테이너의 Postgres 가 운영보다 낮은 마이너 버전인지부터 본다 — 2027-01-01 첫 예약
  실행이 이렇게 실패했다(컨테이너 17.11, 운영 17.12 — 17.12 에서 생긴 `pg_attver`, 아래 §3). 이때는 허용 패턴이 아니라
  이미지 다이제스트를 올린다.
- 그 밖의 스텝(`Prepare vanilla Postgres`·`Apply roles`·`Filter data to public schema`·`Apply data`·`Verify`) —
  `-f snapshot=<전날 폴더>` 로 다시 돌려 그날 덤프만 깨졌는지 가른다. 그날만 실패하면 백업을 다시 돌리고, 전날도 실패하면 덤프
  형식이나 스키마가 바뀐 것이라 아래 §4 함정과 함께 로컬에서 재현한다(공개 로그에는 값이 가려져 있다).

백업을 다시 돌렸거나 워크플로를 고쳤으면 리허설도 다시 돌려 success 인지 확인한다.

**이 리허설이 답하지 않는 것**: Supabase → Supabase 복원의 Pooler 경유 적재 가능 여부, 그리고 §3 원형처럼 3파일을 한
트랜잭션에 넣는 조합(리허설은 schema 단계를 오류 허용으로 따로 돌린다). 스크래치 Supabase 프로젝트가 생기면 같은
워크플로에 그 경로를 추가한다.

## 표준 복원 절차 (Supabase → Supabase)

논리 덤프 복원이라 **전체 시점 복원**만 한다. "일부 테이블만 어제 것으로" 같은 혼합 복원은
아래 부록의 백필 정합성을 깨뜨리므로 금지한다.

### 1. 앱을 먼저 멈춘다

복원 중에 백엔드가 살아 있으면 Flyway 와 애플리케이션 쓰기가 덤프와 뒤섞인다.

```bash
# Lightsail 배포 디렉터리에서
docker compose stop backend
```

### 2. 스냅샷 내려받기

```bash
export AWS_ACCESS_KEY_ID=...           # R2_ACCESS_KEY_ID
export AWS_SECRET_ACCESS_KEY=...       # R2_SECRET_ACCESS_KEY
export AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

aws s3 ls "s3://$R2_BUCKET/2026/08/" --recursive --endpoint-url "$R2_ENDPOINT"
aws s3 cp "s3://$R2_BUCKET/2026/08/22/" ./restore/ --recursive --endpoint-url "$R2_ENDPOINT"

cd restore
gzip -t ./*.sql.gz && gunzip ./*.sql.gz
```

폴더 날짜는 KST 다. UTC 19:15 에 돈 잡이 **다음 날짜** 폴더에 들어가므로, 사고 시각 직전 스냅샷을 고를 때
하루 어긋나기 쉽다.

### 3. 되먹이기 — `roles` → `schema` → `data`

순서가 계약이다. 롤이 없으면 스키마의 소유자·권한 구문이 깨지고, 스키마가 없으면 데이터가 들어갈 곳이 없다.

```bash
# TARGET_DB_URL = 복원 대상 DB 의 Postgres 연결 문자열. prod 를 제자리 복원하는 경우 backup.yml 이 덤프에 쓰는
# 시크릿 SUPABASE_DB_URL(Supabase Session Pooler)과 같은 대상이고, 다른 프로젝트로 되살리면 그쪽 값을 넣는다.
# Pooler 경유로 이 적재가 끝까지 되는지(안 되면 Direct 연결)는 아래 ⚠️ 리허설에서 실측 확정한다.
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file roles.sql \
  --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql \
  --dbname "$TARGET_DB_URL"
```

- `session_replication_role = replica` 는 데이터 적재 동안 트리거·FK 검사를 비활성화한다. 덤프의 COPY 순서가
  FK 위상을 따르지 않기 때문에 이게 없으면 참조 오류로 멈춘다.
- `--single-transaction` + `ON_ERROR_STOP=1` 이라 중간 실패 시 전부 롤백된다 — 반쯤 복원된 DB 가 남지 않는다.
- **복원 대상은 Postgres 17.12 이상이어야 한다**(18 계열이면 18.7 이상 — `SELECT version();` 으로 먼저 확인). 운영 DB 는
  17.12 다(2027-01-01 확인). 17.12 에서 들어온 칼럼 버전 기능 때문에 새로 만든 칼럼마다 내부 옵션 `pg_attver` 가 붙고, 백업이 쓰는 pg_dump(Supabase CLI
  2.117.0 의 17.6)는 이를 걸러 내지 못해 `schema.sql` 에 `ALTER TABLE ONLY … ALTER COLUMN … SET (pg_attver=…);` 줄로
  싣는다(2026-12-15 스냅샷부터). 이 기능이 있는 버전은 실린 값을 무시하고 테이블을 만들 때 매긴 자기 값을 그대로 두지만, 없는
  버전은 `unrecognized parameter "pg_attver"` 로 거절하고 위 조합에서는 그 한 줄이 전체를 롤백시킨다. 낮은 버전에 넣을 수밖에
  없으면 그 줄을 뺀 파일을 `schema.sql` 자리에 넣는다(빼도 복원 결과는 같다):
  `grep -vE 'SET \(pg_attver=[0-9]+\);$' schema.sql > schema.noattver.sql` — `pg_attver` 만 있는 줄만 뺀다. 다른 칼럼 옵션과
  한 줄에 같이 실린 경우(지금 스키마에는 없다)는 남아서 오류로 드러나니, 그 줄에서 `pg_attver=…` 만 지운다.
- ✅ **data 단계는 리허설 워크플로로 검증됐다**(2026-09-24, 바닐라 PG 17, v132 스냅샷, 69개 테이블 행수 일치 —
  위 "복원 리허설" 절). 덤프 `data.sql` 은 Supabase CLI 가 맨 앞에 `SET session_replication_role = replica;`, 맨 뒤에
  `RESET ALL;` 을 이미 넣어 두므로 위 `--command` 는 중복이며 무해하다. 남은 미검증은 둘이다: Supabase Pooler 계정에서
  `session_replication_role` 이 허용되는지(superuser 가 아니면 거부될 수 있다), 그리고 roles→schema→data 3파일을
  **한 트랜잭션**에 넣는 원형(리허설은 schema 를 오류 허용으로 따로 돌린다). 장애 한복판에서 처음 확인하지 말 것.
- 대상이 **비어 있지 않다면** 먼저 비운다. 기존 데이터 위에 덧씌우는 복원은 PK 충돌로 실패하거나,
  통과하더라도 두 시점의 행이 섞인다.

### 4. 바닐라 Postgres 로 복원할 때 (2026-07-17 실검증)

Supabase 가 아니라 일반 Postgres(로컬 검증용 등)에 되살릴 때만 해당한다. 함정이 네 가지다. 대상 버전 조건은 §3 과 같다(17.12
이상) — 전에 받아 둔 `postgres:17` 이미지는 옛 마이너일 수 있으니 새로 받는다(`docker pull postgres:17`).

- `roles.sql` 에는 `ALTER ROLE … SET` 만 들어 있다(예약 롤의 CREATE 는 CLI 가 주석 처리) → `anon` / `authenticated` /
  `service_role` / `authenticator` 롤과 `extensions` · `vault` 스키마를 **미리 만들어 둬야** 한다. 리허설 워크플로는
  롤 이름을 덤프에서 도출해(`ALTER ROLE` · `OWNER TO` · `GRANT`/`REVOKE` 대상 − 덤프가 직접 `CREATE ROLE` 하는 롤) 없는 것만 만든다.
  2026-09-24 실측 선생성 롤 5개: `anon` `authenticated` `authenticator` `postgres`(컨테이너에 이미 있어 건너뜀) `service_role`.
- `schema.sql` 적용 중 `supabase_vault` 확장 없음, `supabase_realtime` publication 없음 오류 2건은 무해하다
  (Supabase 플랫폼 전용). 2026-09-24 실측에서도 이 2건뿐이었다. 단 `--single-transaction` 이면 이 오류가 전체를
  롤백시키므로 바닐라 PG 에서는 schema 단계를 트랜잭션 없이 돌리고 오류 목록을 대조한다.
- `data.sql` 에는 `auth.*` · `storage.*` COPY 블록이 들어 있다(2026-09-24 실측: 비-public 31블록) → 바닐라 PG 에서는
  `public` 스키마만 남기고 걸러낸다. 식별자는 전부 따옴표 형식(`COPY "auth"."users" (…) FROM stdin;`)이다.
- Supabase → Supabase 복원이면 위 셋 다 해당 없이 그대로 쓴다.

### 5. 복원 후 확인

```sql
-- 어느 시점까지 마이그레이션이 적용된 스냅샷인지 (부록 A 의 분기 판단 근거)
SELECT version, description, installed_on, success
FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;
```

백엔드 서버를 새로 만들어 `.env` 를 다시 쓰는 복원이면 `FEE_ACCOUNT_ENC_KEY`·`CLUB_REGISTRATION_ENC_KEY` 를 옛 값과 **같은 값으로** 넣는다(옛 서버 `.env` 나 서버 밖에 둔 사본에서) —
DB 에 든 암호문(회비 계좌번호·동아리 등록 신청 명단)을 푸는 키라, 새로 만들면 백엔드는 정상으로 뜨고 헬스도 통과하지만 그 암호문을 읽는 기능만 실패한다
(회비 계좌 조회·은행 동기화가 오류로 끝난다). 새 키로 이미 띄웠다면 그 사이 저장된 값은 옛 키로 풀리지 않으니, 옛 값을 찾기 전에는 새 키를 버리지 않는다.
옛 값을 찾아 되돌린 뒤에도 그 사이 저장된 값은 다시 입력받아야 한다(회비 계좌는 운영진이 다시 저장, 등록 신청은 다시 제출).

복원한 스냅샷보다 나중에 처리정지 요청으로 앞당겨 파기한 동아리 등록 신청 명단은 복원으로 되살아난다(파기 잡은 보관 기간이 안 지난 행을 다시 지우지 않는다) —
팀 운영 채널에 남긴 신청 자료 id 를 찾아 [`PRIVACY-REQUESTS.md`](./PRIVACY-REQUESTS.md) 2절 4단계의 파기와 5단계의 회칙·거절 사유 지우기를 **백엔드를 올리기 전에** 다시 실행한다
(복원으로 id 번호도 되돌아가, 올린 뒤에는 그 id 가 새 신청에 다시 쓰일 수 있다).

그다음 백엔드를 올린다. 부팅 시 Flyway 가 스냅샷 버전 이후의 마이그레이션을 자동 적용하므로,
**올리기 전에 부록 A 를 확인**한다.

```bash
docker compose up -d
docker compose logs -f backend           # Flyway 적용 로그 확인
curl -s https://api.duings.com/actuator/health
```

마지막으로 회비·면접 화면에서 시각 표기가 맞는지, 최근 지원·결제가 보이는지 눈으로 확인한다.
쓰기 경로도 한 번 확인한다 — 운영진 콘솔에서 공지 1건을 작성했다가 지운다. 외부 모니터([`UPTIME.md`](./UPTIME.md) 에서 운영 중인 것)가
전부 Up 으로 돌아왔는지까지 보고 복구 완료로 기록한다.

덤프에서 복원하면 `scheduled_job_run` 의 `DB_BACKUP` 줄도 그 덤프에 든 시각(그 백업의 직전 백업)으로 돌아간다. 다음 09:00 일간 요약이
백업 경고를 띄울 수 있으니, 복원을 마치면 `gh workflow run backup.yml` 로 새 백업을 한 번 떠 둔다 — 복원된 DB 의 첫 스냅샷도 된다.
오늘(KST) 날짜 폴더에 스냅샷이 이미 있으면 이 백업이 그 폴더를 덮어쓴다(위 '수동 백업') — 복원에 쓴 스냅샷일 수도, 사고 뒤 상태를 담은
스냅샷(복원으로 버린 구간의 유일한 사본)일 수도 있다. 그러니 확인을 모두 마친 뒤에 뜨고(부록 A 가 해당하면 그 검증까지), 2번에서 내려받은
덤프는 새 백업이 success 로 끝날 때까지 지우지 않는다(운영 데이터 전체이니 그 뒤에는 지운다). 사고 뒤 스냅샷이 필요하면 먼저(새 백업이나 늦은 예약 실행이 덮기 전에) 다른
디렉터리에 내려받아 두고(2번의 `aws s3 cp` 에서 폴더 날짜와 받을 곳만 바꾼다), 쓸 일이 끝나면 지운다. 그날 예약 실행이 아직 돌지 않았다면
복원·확인 중에 따로 돌아 오늘 폴더를 그때 상태로 덮어쓸 수 있다 — 복원에 쓴 스냅샷이 오늘 폴더의 것이었다면 내려받은 덤프가 유일한 원본이다.

## 부록 A — V112/V113 비멱등 백필

타임존 2단계에서 `timestamptz` 4컬럼의 저장 왜곡(+9h)을 `- interval '9 hours'` 로 정정했다.
**뺄셈이라 두 번 돌면 −18h 가 된다.** 정상 배포 경로에서는 Flyway 가 1회만 적용하므로 문제가 없고,
위험은 오직 **복원**과 **수동 SQL 재실행** 두 경로뿐이다. 배경은
[`../TIMEZONE.md`](../TIMEZONE.md) "2단계: DB 마이그레이션 계획" 4항(환경 분기)·5항(롤백 시 재왜곡 창) 참조.

| 항목 | V112 | V113 |
|---|---|---|
| 파일 | `V112__tz_stage2_fee_bank_backfill.sql` | `V113__tz_stage2_interview_backfill.sql` |
| prod 적용 | 2026-08-22 릴리스(main `5455ffd7`) — 둘이 **같은 릴리스**로 도달했다 | 좌동 |
| 대상 컬럼 | `payment.paid_at`(NOT NULL) · `payment.voided_at`(nullable) · `bank_transaction.transaction_at`(NOT NULL) | `interview_round.assignment_completed_at`(nullable) |
| 보정 | `- interval '9 hours'` | 동일 |
| 실행 조건 | Flyway placeholder `${apply_tz_backfill}` — `application-prod.yml` 만 `"true"`, 공통·테스트 `application.yml` 은 `"false"`(WHERE 절이 거짓이라 no-op) | 동일(V112 인프라 재사용) |
| 왜곡 시 가시 신호 | 회비 화면 시각이 일제히 9h 어긋남 | 공개 활동 피드의 면접 확정 시각이 9h 어긋남 |

placeholder 를 정의하지 않은 환경은 부팅 단계에서 즉시 실패한다(조용한 누락 없음). 체크섬은 치환 전 원문
기준이라 환경 간 불일치도 생기지 않는다.

### 복원 시 분기 (3가지)

위 5절의 `flyway_schema_history` 조회 결과로 판단한다.

1. **최대 버전 ≥ 113** — 스냅샷 데이터에 보정이 이미 반영돼 있다. 재기동해도 Flyway 가 다시 적용하지 않는다.
   **추가 조치 없음.**
2. **최대 버전 < 112** — 스냅샷 데이터는 왜곡 상태이고, 그게 **정상**이다(당시 코드와 정합). 재기동 시
   V112·V113 이 1회 적용되며 이것이 올바른 경로다. 손대지 말고 그냥 올린다.
3. **혼합 복원** — 스냅샷(<112)에 그 이후 신코드가 쓴 행이 섞여 들어간 상태. 섞인 행은 이미 정합이라
   백필이 −18h 로 망가뜨린다. **이 복원은 하지 않는다** — 전체 시점 복원만 한다.

### 검증 SQL (복원·재기동 후)

최근 행의 시각이 실제 발생 시각(KST 업무시간대가 자연스럽다)과 맞는지 본다. 9h 어긋나 있으면 미적용,
18h 어긋나 있으면 이중 적용이다.

```sql
SELECT max(paid_at) FROM payment;
SELECT max(transaction_at) FROM bank_transaction;
SELECT max(assignment_completed_at) FROM interview_round;
```

### 실패·롤백 대응

- **마이그레이션 실패** = 부팅 실패 = 배포 자동 롤백. 각 마이그레이션은 트랜잭션이라 부분 적용이 남지 않는다.
- **백필 적용 후 앱만 구버전으로 롤백**하면, 롤백 창 동안 구코드(KST 벽시계 저장)가 쓴 행만 다시 +9h 로
  왜곡되어 한 컬럼에 두 regime 이 섞인다. 이때 V112·V113 은 재실행되지 않는다. 복구는 **그 창에 들어온 행만**
  표적 보정하는 것이다 — 창 경계는 배포 로그 타임스탬프와 행의 `created_at` 으로 잡는다.
  전 구간에 다시 `- interval '9 hours'` 를 돌리면 정상 행까지 −18h 가 된다.
- 백필 마이그레이션은 되돌릴 스크립트가 없다. **선행 백업이 전제**다(위 "수동 백업").
