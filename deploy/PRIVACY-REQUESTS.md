# 개인정보 요청 런북 — 동아리 등록 신청 명단

중앙동아리 등록 신청서의 회원 명단·임원·지도교수 정보는 **신청자가 아닌 사람**의 개인정보다. 처리방침은 명단에 포함된 분이
수집 출처·목적 확인, 처리정지·삭제, 동의 철회를 요구할 수 있다고 알린다. 이 문서는 그 요구를 받았을 때와, 백엔드를 되돌려 파기 잡이 멈췄을 때 손으로 할 일이다.

- 저장: `club_registration.encrypted_details` 에 AES-256-GCM 암호문으로만 있다(키 `CLUB_REGISTRATION_ENC_KEY`). **SQL 로 이름·학번을 찾을 수 없다** — 사람을 찾는 일은 총동연 화면에서 한다.
- 보관: 심사가 끝난 뒤(승인·반려·취소) 45일. 매일 04:45 KST `ClubRegistrationPurgeJob` 이 암호문을 지우고 `pii_purged_at` 을 남긴다. 회칙·회원 수·처리 결과는 동아리 기록으로 남는다.
- 백업: 처리방침 3조 "파기 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 해당 개인정보가 남을 수 있으며"(`frontend/apps/web/app/terms/page.tsx`)대로 백업에는 30일 동안 암호문으로 남는다.
- 시각 칸은 저장 존(운영 JVM=UTC) 벽시계다(TIMEZONE.md 의 system regime). 아래 SQL 이 `now() AT TIME ZONE 'UTC'` 를 쓰는 이유다 — 접속 도구의 세션 시간대(KST 등)와 무관하게 맞는다.
- 실행: 운영 DB(Supabase 운영 프로젝트 SQL Editor). 실행한 날짜·요청 경로·신청 자료 id·실행한 사람을 팀 운영 채널에 남긴다. 아래 `UPDATE` 는 모두 바뀐 행의 id 를 돌려준다(`RETURNING`) — 몇 건·어느 신청이 바뀌었는지 결과 표로 본다. SQL 은 한 번에 한 문장씩 실행한다(여러 문장을 함께 실행하면 마지막 문장의 결과만 보일 수 있다).
- 이 문서의 SQL 을 바꾸면 `backend/src/test/java/com/duing/domain/clubregistration/ClubRegistrationRunbookSqlTest.java` 의 상수도 같이 바꾼다(런북만 바꾼 PR 은 백엔드 CI 가 돌지 않는다).

## 0. 요청을 받으면 먼저

- **받는 곳**: 운영팀 이메일. 총동연이 받은 요청은 당일 운영팀 이메일로 넘긴다.
- **본인 확인**(개인정보 보호법 시행령 제46조): 로그인한 두잉 계정의 1:1 문의나 학교 이메일로 온 요청인지 본다. 아니면 명단에 적힌 전화번호로 문자를 보내 회신을 받는다(요청에 적힌 번호로 보내지 않는다). 지도교수는 학교 이메일로 확인한다. **본인인지 확인되기 전에는 명단에 있는지도 알려 주지 않는다.**
- **기한**: 출처·목적 확인은 바로, 늦어도 3일 안에 답한다(거부할 때도 3일 안에 근거와 사유를 알린다). 열람·정정·삭제·처리정지는 받은 날부터 10일 안에 처리하고 결과를 알린다.
- **보여 줄 범위**: 그분의 행만 옮겨 알려 준다. 명단 화면을 캡처해 보내지 않는다(다른 사람의 행이 함께 나간다).

## 1. 출처·목적 확인 요청

1. 요청한 분에게 **동아리 이름**을 받는다(명단은 암호문이라 이름·학번으로는 찾을 수 없다).
2. 총동연 계정으로 `/admin/clubs` 의 '전체' 탭에서(처음에는 '승인 대기' 탭이 열린다) 그 동아리를 찾아 상세의 '신청 자료'를 연다. 명단 표에서 요청한 분의 행(이름·학번)을 확인한다.
   - '보관 기간이 지나 … 파기했습니다' 로 보여도 아래 3단계까지 본 뒤에 끝낸다.
3. 동아리가 목록에 보이든 안 보이든 아래 SQL 을 **항상** 돌려 같은 이름의 신청 자료를 모두 찾는다. 취소한 신청의 이름은 다른 학생이 다시 쓸 수 있어, 옛 신청이 같은 명단의 암호문을 들고 남아 있을 수 있다(화면은 취소·폐쇄로 삭제된 동아리를 보여 주지 않는다).
   - `pii_purged_at` 이 비어 있는 행은 아직 암호문이 있다. 요청한 분이 처리정지를 원하면 2절의 절차대로 지울지 정한다.
   - 모든 행에 `pii_purged_at` 이 있으면 2절 1·2단계(다른 이름 찾기·'같은 신청자' SQL)까지 돌려 보고, 남은 행이 없을 때 이미 지웠다고 안내하고 끝낸다. 남은 행이 있으면 2절 2단계의 확인 방법으로 요청한 분이 있는지 본다. 취소된 행은 화면으로 볼 수 없으니, 자료가 남아 있을 수 있다고 알리고 처리정지를 원하는지 묻는다.
   - 글자가 하나라도 다르면 나오지 않는다. 띄어쓰기를 바꿔서도 돌리고, 총동연이 이름을 고쳤거나 다른 이름으로 낸 적이 있는지 총동연과 요청한 분에게 물어 그 이름으로도 돌린다.
   - 한 줄도 나오지 않으면 위처럼 이름을 바꿔 다시 찾는다. 그렇게 돌려도 없으면 '이미 지웠다'가 아니라 '이 이름으로 받은 신청 자료가 없다'고 안내한다.

```sql
SELECT r.id, r.club_id, c.name, c.status, c.deleted_at, r.reviewed_at, r.cancelled_at, r.pii_purged_at
  FROM club_registration r JOIN club c ON c.id = r.club_id
 WHERE c.name = '<동아리 이름>';
```

4. 안내 문구(그대로 보내도 된다):
   > 이 정보는 ○○ 동아리 등록을 신청한 학생(신청자)이 신청서에 적어 제출한 것입니다. 목적은 동아리 등록 심사(회원·임원·지도교수 요건 확인)와 동아리 등록 확인이며, 대구대학교 총동아리연합회가 심사하고 학교에 제출할 수 있습니다. 두잉에서는 심사가 끝난 뒤 45일이 지나면 파기됩니다. 이 정보의 처리를 멈추거나 지워 달라고 요구할 수 있고, 동의하신 적이 있다면 동의를 철회할 수 있습니다. 원하시면 이 메일에 답해 주세요.

## 2. 처리정지 요청 — 그 신청 자료를 앞당겨 파기

1. 1절의 이름 검색 SQL 로 신청 자료 id(`r.id`)를 **모두** 확인한다. 신청자가 다른 행(회장이 취소한 뒤 부회장이 같은 명단으로 다시 낸 경우 등)과 이미 파기된 행도 넣는다 — 같은 신청자가 다른 이름으로 낸 신청을 찾는 실마리다. 이어서 id 마다 아래 SQL 로 그 신청자가 쓴 동아리 이름을 모두 보고, 처음 보는 이름이면 그 이름으로 1절의 이름 검색부터 다시 한다. 새 이름이 더 나오지 않을 때까지 되풀이한다(다른 신청자가 그 이름으로 같은 명단을 냈을 수 있다).

```sql
SELECT DISTINCT c.name
  FROM club_registration r JOIN club c ON c.id = r.club_id
 WHERE r.requester_user_id = (SELECT requester_user_id FROM club_registration WHERE id = <신청 id>);
```

2. 1단계에서 찾은 id 마다 아래 SQL 을 한 번씩 돌려, 같은 신청자가 낸 신청 자료 중 아직 파기되지 않은 것을 모두 찾는다. 신청을 취소하고 다시 내면 옛 신청 행이 취소 뒤 45일 동안 같은 명단 암호문을 들고 남는다(동아리가 삭제돼 총동연 화면에 없고, 이름을 바꿔 냈으면 1절의 이름 검색에도 잡히지 않는다) — 그 행까지 지워야 처리정지가 끝난다.

```sql
SELECT id, club_id, reviewed_at, cancelled_at
  FROM club_registration
 WHERE requester_user_id = (SELECT requester_user_id FROM club_registration WHERE id = <신청 id>)
   AND pii_purged_at IS NULL;
```

   - 암호문이라 행마다 요청한 분이 들어 있는지는 SQL 로 가릴 수 없다. 취소된 행(`cancelled_at` 있음)은 어차피 파기 대기라 모두 지운다. 취소되지 않은 행(심사 중·반려·승인 — `cancelled_at` 없음)은 화면의 명단에서 요청한 분을 이미 확인한 신청을 빼고는 바로 지우지 않는다. 총동연 계정으로 `/admin/clubs/<club_id>` 를 열어 신청 자료(명단·지도교수)에서 요청한 분이 있는지 본 뒤, 있을 때만 지운다(운영 중인 다른 동아리의 자료일 수 있다). 명단이 없는 단과대 신청은 지도교수 칸에서 본다. 화면에 신청 자료가 있으나 요청한 분이 없으면 남긴다. 신청 자료에 '명단을 불러오지 못했습니다…'(단과대 신청은 '지도교수 정보를 불러오지 못했습니다…') 안내가 보이면(승인·반려된 신청은 접힌 '신청 자료'를 펼쳐야 보인다) 복호화 실패다(중앙동아리는 요건 점검에 '확인 불가'도 함께 나온다). '신청 자료를 불러오지 못했습니다.'와 '다시 시도' 버튼이 보이면 단순 조회 실패이니 다시 시도한다. 복호화 실패면 화면을 보는 사람이 직접 지우지 않고 개발 담당에 넘긴다 — 개발 담당은 다른 신청에도 같은 안내가 나오는지 먼저 본다(모두 그렇다면 키 문제이니 지우지 않고 `CLUB_REGISTRATION_ENC_KEY` 부터 본다). 그 행만 그렇다면 심사에도 못 쓰는 자료이니 총동연에 알린 뒤 지운다. 1절에서 확인하려던 신청에 같은 안내가 나와도 같다. 화면에 동아리 내용 없이 '동아리 정보를 불러오지 못했습니다.'만 보이면 새로고침해 본다(없는 동아리와 일시 조회 장애가 같은 문구다). 그래도 같으면 개발 담당이 그 `club_id` 의 `club.deleted_at` 을 확인해(`SELECT id, status, deleted_at FROM club WHERE id = <club_id>;`), 값이 있을 때만(폐쇄된 동아리) 심사에 더 쓰이지 않는 자료이므로 지운다. 값이 없으면 동아리는 살아 있고 화면 조회만 실패한 것이니 지우지 않는다 — 주소의 `club_id` 와 로그인 계정(총동연)을 다시 보고, 화면이 열릴 때까지 이 행의 확인을 끝난 것으로 치지 않는다(6단계 안내도 그 뒤에 한다 — 오래 걸리면 이미 지운 행의 결과부터 알리고 이 행은 확인 중이라고 알린다). 키 문제로 미룬 행과 다시 시도해도 열리지 않는 행도 같다 — 화면에서 확인할 때까지 끝난 것으로 치지 않는다.
3. 지울 행 가운데 심사 중(승인 대기) 신청이 있으면 먼저 총동연에 알린다 — 지우면 명단·임원·지도교수 요건을 확인할 수 없다(화면에 '파기됨'). 신청자에게는 그분을 뺀 명단으로 취소 뒤 다시 신청하도록 안내한다.
4. 2단계에서 지우기로 한 id 전부에 아래 SQL 을 id 마다 한 번씩 실행한다. 실행마다 그 신청 id 한 줄이 나와야 한다(아무 행도 나오지 않으면 이미 파기됐다). 심사 중(승인 대기)인 신청도 지운다 — '3. 롤백 때' 의 수동 파기 SQL 과 달리 건너뛰지 않는다.

```sql
UPDATE club_registration
   SET encrypted_details = NULL,
       pii_purged_at = (now() AT TIME ZONE 'UTC'),
       updated_at = (now() AT TIME ZONE 'UTC')
 WHERE id = <신청 id> AND pii_purged_at IS NULL
RETURNING id;
```

5. 암호문 밖에 남은 정보를 확인한다 — 위 SQL 은 명단 암호문만 지운다.
   - **총동연의 복사본**: 이 신청의 명단을 복사하거나 저장한 파일이 있는지 묻고, 있으면 지운 뒤 지웠다는 답을 받는다.
   - **학교 제출분**: 총동연에 이 명단을 학교에 냈는지, 냈다면 어느 부서인지 묻는다. 냈으면 총동연을 통해 그 부서에 요청을 전달하고, 학교 문서는 학교의 보존 기준을 따른다고 요청한 분에게 알린다.
   - **회칙과 거절 사유**: 회칙(`club_registration.bylaws_text`)과 거절 사유(`club.rejection_reason`, `club_audit_event.reason`)에는 파기가 닿지 않는다. 요청한 분의 이름·연락처가 있는지 보고, 있으면 개발 담당이 그 부분만 지운다.
6. 요청한 분에게 처리 결과와 함께, 처리방침 3조대로 파기 전에 만든 백업에는 백업 생성 뒤 30일 동안 암호문으로 남는다고 알린다.

## 3. 롤백 때 — 파기 잡이 멈춘 동안

`ClubRegistrationPurgeJob` 이 없는 이미지(동아리 등록 신청 이전)로 백엔드를 되돌리면 파기가 멈춘다([README.md](./README.md) 의 '동아리 등록 신청 — 롤백 때').

- **수동 파기 SQL 과 심사 시각 채우기 SQL 앞에는 언제나 아래 SQL 을 먼저 돌린다.** 옛 이미지는 반려된 신청이 재심사로 다시 승인 대기가 될 때 심사 시각을 비우지 않는다. 승인 대기인 동안은 수동 파기 SQL 과 잡이 건너뛰지만, 낡은 심사 시각을 남긴 채 되돌린 동안 다시 승인·반려되면 채우기 SQL 도 건너뛰어(심사 시각이 이미 있다) 새 심사일이 아니라 처음 반려한 날부터 45일이 세어져 일찍 지워진다.

```sql
UPDATE club_registration r
   SET reviewed_at = NULL,
       updated_at = (now() AT TIME ZONE 'UTC')
  FROM club c
 WHERE c.id = r.club_id
   AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
   AND r.reviewed_at IS NOT NULL AND r.cancelled_at IS NULL
RETURNING r.id;
```

- **되돌린 상태가 하루를 넘기면** 매일 한 번(04:45 KST 무렵) 위 SQL 에 이어 아래 SQL 을 돌린다 — 잡과 같은 조건이다. 동아리가 승인 대기인(심사 중) 신청은 심사 시각이 남아 있어도 건너뛴다.

```sql
UPDATE club_registration r
   SET encrypted_details = NULL,
       pii_purged_at = (now() AT TIME ZONE 'UTC'),
       updated_at = (now() AT TIME ZONE 'UTC')
 WHERE r.pii_purged_at IS NULL
   AND COALESCE(r.reviewed_at, r.cancelled_at) < (now() AT TIME ZONE 'UTC') - INTERVAL '45 days'
   AND NOT EXISTS (SELECT 1 FROM club c
                    WHERE c.id = r.club_id
                      AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
                      AND r.cancelled_at IS NULL)
RETURNING r.id;
```

- **다시 올린 직후**(첫 04:45 KST 잡 실행 전에) 맨 위의 낡은 심사 시각 비우기 SQL 을 한 번 돌리고, 이어서 아래 SQL 을 한 번 돌린다. 옛 이미지는 심사 시각을 쓰지 않아, 되돌린 동안 승인·반려된 신청은 그대로 두면 파기 대상에 영영 들지 않는다. 동아리의 마지막 상태 변경 시각을 넣으므로 그 사이 운영 중단 등 상태 변경이 또 있었으면 그만큼 늦게 파기된다(받아들인다). 되돌린 동안 재심사로 대기가 됐다가 비우기 SQL 을 돌리기 전에 다시 승인·반려된 신청은 처음 반려일 기준으로 일찍 파기된다(받아들인다 — 되돌린 동안 승인·반려를 미루는 이유다).

```sql
UPDATE club_registration r
   SET reviewed_at = c.status_changed_at,
       updated_at = (now() AT TIME ZONE 'UTC')
  FROM club c
 WHERE c.id = r.club_id
   AND r.reviewed_at IS NULL AND r.cancelled_at IS NULL
   AND c.status <> 'PENDING_APPROVAL' AND c.status_changed_at IS NOT NULL
RETURNING r.id;
```
