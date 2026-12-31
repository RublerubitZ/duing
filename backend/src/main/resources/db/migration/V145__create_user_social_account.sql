-- 소셜 로그인 연결(스펙 2026-12-18-kakao-login-link-design §5.1). 지금 provider 는 KAKAO 하나다.
-- 가입한 회원이 자기 계정에 덧붙이는 두 번째 로그인 수단 — 이 테이블만으로 생기는 회원은 없다.
-- 해제는 soft delete 이고 그때 provider_user_id 를 NULL 로 지운다(목적이 끝난 식별자를 남기지 않는다).
-- 시각은 system regime TIMESTAMP(운영 JVM UTC) — BaseEntity 감사 필드.
-- 새 테이블만 만드는 Expand-only 라 BE 롤백 시 이전 이미지는 이 테이블을 무시한다.
CREATE TABLE IF NOT EXISTS user_social_account (
    id               BIGSERIAL PRIMARY KEY,
    user_id          BIGINT      NOT NULL REFERENCES users (id),
    provider         VARCHAR(20) NOT NULL,
    provider_user_id VARCHAR(64),
    created_at       TIMESTAMP   NOT NULL,
    updated_at       TIMESTAMP   NOT NULL,
    deleted_at       TIMESTAMP,
    -- 활성 행은 회원번호가 있고, 해제된 행은 회원번호가 없다(엔티티 @SQLDelete 가 두 칸을 함께 바꾼다).
    CONSTRAINT chk_user_social_account_provider_user_id CHECK ((deleted_at IS NULL) = (provider_user_id IS NOT NULL))
);

-- 한 카카오 계정은 한 회원에게만. 위반 = 다른 회원에게 연결된 카카오 계정.
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_social_account_provider_user_active
    ON user_social_account (provider, provider_user_id)
    WHERE deleted_at IS NULL;

-- 한 회원에게 제공자당 하나만. 위반 = 내 계정에 다른 카카오 계정이 연결됨.
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_social_account_user_provider_active
    ON user_social_account (user_id, provider)
    WHERE deleted_at IS NULL;

-- 앱은 세션 풀러의 단일 롤로 접근하므로 정책 없이 ENABLE 만으로 외부 직접 접근을 차단한다(전 테이블 공통).
ALTER TABLE user_social_account ENABLE ROW LEVEL SECURITY;
