-- 모집 마감 기록(#1583, 스펙 2026-12-10-recruitment-close-record-design §2).
-- closed_via: 어느 경로로 닫혔는지 — MANAGER(운영진 수동)·ADMIN_FORCE(총동연 강제)·AUTO(자동, 종료 7일 경과)·
--   NEW_RECRUITMENT(새 모집 등록 때 만료-OPEN 정리)·CLUB_DEACTIVATION(운영 중단 일괄)·CLUB_CLOSURE(폐쇄). 문자열 enum(RecruitmentClosedVia).
-- closed_by: 마감한 사람. 자동 마감은 비운다. 탈퇴는 soft-delete 라 FK 가 깨지지 않는다(V100 created_by·revoked_by 전례).
-- 소급 없음 — 기존 CLOSED 행은 경로를 알 수 없어 둘 다 NULL 로 두고, 화면은 NULL 이면 아무것도 표시하지 않는다.
-- recruitment.status 처럼 CHECK 는 두지 않는다 — 값은 enum 바인딩으로만 쓰이고, 값을 늘릴 때 CHECK 갱신 마이그레이션이 따로 필요해진다.
-- nullable 추가(Expand-only)라 BE 자동 롤백 시 이전 이미지는 칼럼을 매핑하지 않아 validate 를 통과하고, INSERT·마감 UPDATE 는 이 칸을 NULL 로 둔다.
ALTER TABLE recruitment
    ADD COLUMN IF NOT EXISTS closed_via VARCHAR(30),
    ADD COLUMN IF NOT EXISTS closed_by  BIGINT REFERENCES users (id);
