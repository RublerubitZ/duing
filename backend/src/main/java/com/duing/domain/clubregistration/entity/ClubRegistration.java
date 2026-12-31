package com.duing.domain.clubregistration.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 학생의 동아리 등록 신청 자료(V142, 스펙 §6-1). 이 행이 있는 동아리가 '학생 신청'이다.
 *
 * <p>BaseEntity 를 상속하지 않는다 — deleted_at 이 없어 ddl-auto: validate 가 기동을 막는다(선례 Notification).
 * 동아리는 JPA 연관이 아니라 id 로 든다(삭제된 동아리를 연관으로 읽는 함정 방지).
 * 시각 칸은 모두 system regime(운영 JVM UTC) — 무클럭 now() 대신 호출자가 TimeMapper.systemNow(clock) 로 만들어 넘긴다.
 */
@Getter
@Entity
@Table(name = "club_registration")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ClubRegistration {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "club_id", nullable = false, unique = true)
    private Long clubId;

    @Column(name = "requester_user_id", nullable = false)
    private Long requesterUserId;

    // 제출 때의 중앙 여부 — 총동연이 나중에 중앙 지정을 바꿔도 요건 점검은 이 값을 쓴다.
    @Column(name = "central_club", nullable = false)
    private boolean centralClub;

    @Column(name = "member_count", nullable = false)
    private int memberCount;

    @Column(name = "min_members_required", nullable = false)
    private int minMembersRequired;

    // 명단·임원·지도교수 JSON 의 암호문. 단과대이고 지도교수가 없거나, 파기되면 null.
    @Column(name = "encrypted_details", columnDefinition = "TEXT")
    private String encryptedDetails;

    @Column(name = "advisor_consent_confirmed", nullable = false)
    private boolean advisorConsentConfirmed;

    @Column(name = "bylaws_text", columnDefinition = "TEXT")
    private String bylawsText;

    @Column(name = "bylaws_covers_membership", nullable = false)
    private boolean bylawsCoversMembership;

    @Column(name = "bylaws_covers_officers", nullable = false)
    private boolean bylawsCoversOfficers;

    @Column(name = "bylaws_covers_finance", nullable = false)
    private boolean bylawsCoversFinance;

    @Column(name = "consented_at", nullable = false)
    private LocalDateTime consentedAt;

    // 종교 동아리만 받는 민감정보(종교) 별도 동의. 분과·카테고리는 나중에 바뀔 수 있어 제출 때의 값으로 남긴다.
    @Column(name = "sensitive_consent", nullable = false)
    private boolean sensitiveConsent;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;

    @Column(name = "pii_purged_at")
    private LocalDateTime piiPurgedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** 제출 — 동의는 제출과 함께 받으므로 동의 시각이 곧 제출 시각이다. 종교 동아리는 {@link #recordSensitiveConsent()} 도 부른다. */
    public static ClubRegistration submit(Long clubId, Long requesterUserId, boolean centralClub, int memberCount,
                                          int minMembersRequired, String encryptedDetails,
                                          boolean advisorConsentConfirmed, String bylawsText,
                                          boolean bylawsCoversMembership, boolean bylawsCoversOfficers,
                                          boolean bylawsCoversFinance, LocalDateTime consentedAt) {
        ClubRegistration registration = new ClubRegistration();
        registration.clubId = clubId;
        registration.requesterUserId = requesterUserId;
        registration.centralClub = centralClub;
        registration.memberCount = memberCount;
        registration.minMembersRequired = minMembersRequired;
        registration.encryptedDetails = encryptedDetails;
        registration.advisorConsentConfirmed = advisorConsentConfirmed;
        registration.bylawsText = bylawsText;
        registration.bylawsCoversMembership = bylawsCoversMembership;
        registration.bylawsCoversOfficers = bylawsCoversOfficers;
        registration.bylawsCoversFinance = bylawsCoversFinance;
        registration.consentedAt = consentedAt;
        registration.createdAt = consentedAt;
        registration.updatedAt = consentedAt;
        return registration;
    }

    /** 종교 동아리의 민감정보(종교) 별도 동의 — 신청자의 동의와 '명단 전원에게 받았다'는 확인이다. 시각은 consentedAt 과 같다. */
    public void recordSensitiveConsent() {
        this.sensitiveConsent = true;
    }

    /** 승인 대기를 떠난 시각(승인·반려) — 쓰는 곳은 총동연 상태 변경 리스너(BE-3). */
    public void markReviewed(LocalDateTime at) {
        this.reviewedAt = at;
        this.updatedAt = at;
    }

    /** 다시 승인 대기로 돌아오면(재심사) 심사 시각을 지운다. 시각 인자가 없어 updated_at 은 건드리지 않는다. */
    public void clearReviewed() {
        this.reviewedAt = null;
    }

    /** 학생 취소·다시 신청·탈퇴 자동 취소. 연쇄 정리의 flush·clear 전에 불러야 함께 저장된다(스펙 §7-3). */
    public void markCancelled(LocalDateTime at) {
        this.cancelledAt = at;
        this.updatedAt = at;
    }
}
