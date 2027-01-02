-- 동아리 일정을 누구나 볼 수 있게 공개하는 설정. 기존 행은 모두 is_public = FALSE 라 드러나는 기존 일정이 없다.
ALTER TABLE club_event ADD COLUMN IF NOT EXISTS is_public        BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE club_event ADD COLUMN IF NOT EXISTS poster_image_url VARCHAR(500);
ALTER TABLE club_event ADD COLUMN IF NOT EXISTS link_url         VARCHAR(500);
-- 총동연이 공개를 내린 시각. 값이 있으면 운영진이 다시 켜도 공개되지 않는다.
ALTER TABLE club_event ADD COLUMN IF NOT EXISTS public_hidden_at TIMESTAMPTZ;

-- 총동연이 동아리 홍보글·홈 배너에 한 조치. 고치거나 지우지 않는 기록이다.
CREATE TABLE IF NOT EXISTS club_promotion_admin_action (
    id            BIGSERIAL    PRIMARY KEY,
    club_id       BIGINT       NOT NULL REFERENCES club(id),
    target_type   VARCHAR(20)  NOT NULL,
    target_id     BIGINT       NOT NULL,
    target_title  VARCHAR(120) NOT NULL,
    action        VARCHAR(20)  NOT NULL,
    reason        VARCHAR(200),
    actor_user_id BIGINT       NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ  NOT NULL,
    CONSTRAINT chk_club_promotion_admin_action_reason
        CHECK (action = 'RESTORE' OR (reason IS NOT NULL AND btrim(reason) <> ''))
);

CREATE INDEX IF NOT EXISTS idx_club_promotion_admin_action_target
    ON club_promotion_admin_action (target_type, target_id, id DESC);

ALTER TABLE club_promotion_admin_action ENABLE ROW LEVEL SECURITY;
