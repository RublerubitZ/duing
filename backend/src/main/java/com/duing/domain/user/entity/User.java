package com.duing.domain.user.entity;

import com.duing.global.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.annotations.SQLRestriction;

@Getter
@Entity
// 더티 플러시가 변경 컬럼만 UPDATE 한다(#776). 무잠금 조회 뒤 한 컬럼을 고쳐도 그 사이 커밋된 status·token_version 이 옛 값으로 돌아가지 않는다(#760 전례).
// 잠금은 같은 컬럼의 읽고-올리기(token_version·failed_login_attempts) 직렬화용으로 남는다.
@DynamicUpdate
@Table(name = "users")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@SQLDelete(sql = "UPDATE users SET deleted_at = NOW() WHERE id = ?")
@SQLRestriction("deleted_at IS NULL")
public class User extends BaseEntity {

    @Column(name = "student_id", nullable = false, unique = true, length = 20)
    private String studentId;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UserRole role;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Grade grade;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private College college;

    @Column(nullable = false, length = 50)
    private String major;

    @Column(nullable = false, length = 13)
    private String phone;

    /** MO 인증 완료 시각 — null 은 전환 이전 자기신고 번호(미인증). 운영 구분·소급 인증 유도 근거 (spec §9.1). */
    @Column(name = "phone_verified_at")
    private LocalDateTime phoneVerifiedAt;

    @Column(name = "terms_agreed_at", nullable = false)
    private LocalDateTime termsAgreedAt;

    @Column(name = "failed_login_attempts", nullable = false)
    private int failedLoginAttempts;

    @Column(name = "locked_until")
    private LocalDateTime lockedUntil;

    @Column(name = "token_version", nullable = false)
    private int tokenVersion;

    /** 계정 상태. 정지(SUSPENDED)면 로그인·JWT 인증이 모두 차단된다. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UserStatus status = UserStatus.ACTIVE;

    /** 마지막 로그인 성공 시각. 기존 회원은 백필하지 않았으므로 null 은 "기록 없음"이다. */
    @Column(name = "last_login_at")
    private LocalDateTime lastLoginAt;

    /** 관리자 내부 메모 — 사용자에게 절대 노출하지 않는다(ADMIN 전용 응답에만 포함). */
    @Column(name = "admin_note", columnDefinition = "TEXT")
    private String adminNote;

    /**
     * 학년이 실제로 바뀐 마지막 시각(V135). 1학기 학년 제안이 그해 1월 1일(서울) 이후 바꾼 회원을 뺀다 — 1~2월에 미리 올린
     * 학년에 3월 팝업이 한 학년을 더 올리라고 권하지 않게. null 은 기록 없음(기존 회원·가입 뒤 학년 미변경).
     */
    @Column(name = "grade_changed_at")
    private Instant gradeChangedAt;

    @Builder(access = AccessLevel.PRIVATE)
    private User(
            String studentId,
            String name,
            String passwordHash,
            UserRole role,
            Grade grade,
            College college,
            String major,
            String phone,
            LocalDateTime termsAgreedAt
    ) {
        this.studentId = studentId;
        this.name = name;
        this.passwordHash = passwordHash;
        this.role = role;
        this.grade = grade;
        this.college = college;
        this.major = major;
        this.phone = phone;
        this.termsAgreedAt = termsAgreedAt;
    }

    public static User create(
            String studentId,
            String name,
            String passwordHash,
            UserRole role,
            Grade grade,
            College college,
            String major,
            String phone,
            LocalDateTime termsAgreedAt
    ) {
        return User.builder()
                .studentId(studentId)
                .name(name)
                .passwordHash(passwordHash)
                .role(role)
                .grade(grade)
                .college(college)
                .major(major)
                .phone(phone)
                .termsAgreedAt(termsAgreedAt)
                .build();
    }

    /** 현재 시각 기준으로 계정이 로그인 잠금 상태인지 판정한다. */
    public boolean isLocked(LocalDateTime now) {
        return lockedUntil != null && lockedUntil.isAfter(now);
    }

    /**
     * 로그인 실패를 1건 기록한다. 연속 실패가 {@code maxAttempts} 에 도달하면
     * {@code lockDuration} 만큼 계정을 잠그고 실패 카운터를 0으로 리셋한다.
     */
    public void recordFailedLogin(int maxAttempts, Duration lockDuration, LocalDateTime now) {
        this.failedLoginAttempts += 1;
        if (this.failedLoginAttempts >= maxAttempts) {
            this.lockedUntil = now.plus(lockDuration);
            this.failedLoginAttempts = 0;
        }
    }

    /** 로그인 성공 시 실패 카운터·잠금을 초기화하고 마지막 로그인 시각을 남긴다. */
    public void recordSuccessfulLogin(LocalDateTime now) {
        clearLoginLock();
        this.lastLoginAt = now;
    }

    /**
     * 비밀번호 오입력 실패 횟수와 잠금을 푼다 — 로그인 성공과 비밀번호 재설정(등록된 번호로 본인 확인)에서 부른다.
     * {@link #changePassword} 에 넣지 않아 로그인한 채 비밀번호를 바꾸는 경로는 풀지 않는다. 그때 계정이 잠겨 있었다면
     * 바꾼 뒤의 재로그인은 남은 시간을 기다려야 한다.
     */
    public void clearLoginLock() {
        this.failedLoginAttempts = 0;
        this.lockedUntil = null;
    }

    /**
     * 비밀번호 없이 들어온 로그인(카카오)의 기록 — 마지막 로그인 시각만 바꾼다.
     * 실패 횟수와 잠금은 건드리지 않는다. 여기서 풀면 비밀번호를 추측하던 쪽에 시도 횟수가 다시 생긴다.
     */
    public void recordSocialLogin(LocalDateTime now) {
        this.lastLoginAt = now;
    }

    public boolean isActive() {
        return this.status == UserStatus.ACTIVE;
    }

    /** 계정을 이용 정지 상태로 만든다. 세션 폐기·토큰 무효화는 호출 측(서비스)이 함께 조율한다. */
    public void suspend() {
        this.status = UserStatus.SUSPENDED;
    }

    /** 이용 정지를 해제한다. token_version 은 되돌리지 않는다 — 재로그인하면 그만이다. */
    public void unsuspend() {
        this.status = UserStatus.ACTIVE;
    }

    /**
     * 관리자 메모를 교체한다. 빈 문자열은 그대로 저장한다(= 메모 비우기, 그 자체가 감사 대상 행위).
     * 단 "내용이 같으면 아무것도 하지 않는다"는 판정은 호출 측(서비스)이 한다 — 여기까지 왔다면 실질 변경이다.
     */
    public void changeAdminNote(String note) {
        this.adminNote = note;
    }

    /** 전역 역할을 바꾼다. 세션 폐기·토큰 무효화는 호출 측(서비스)이 함께 조율한다. */
    public void changeRole(UserRole role) {
        this.role = role;
    }

    /** 토큰 버전을 올려 기존에 발급된 모든 액세스 토큰을 무효화한다(로그아웃·자격 변경·탈퇴·관리자 조치). */
    public void bumpTokenVersion() {
        this.tokenVersion += 1;
    }

    /**
     * 프로필(이름·학년·단과대학·전공)을 수정한다. 학번·전화번호는 변경 대상이 아니다(번호 변경은 MO 재인증 필요).
     * 학년·단과대학·전공은 선택값으로, null 전달 시 각각 기존 값을 유지한다. 학년이 실제로 바뀌면 {@code now} 를 남긴다.
     */
    public void updateProfile(String name, Grade grade, College college, String major, Instant now) {
        this.name = name;
        if (grade != null) {       // 학년은 선택 — 전달되지 않으면(null) 기존 값을 유지한다
            changeGrade(grade, now);
        }
        if (college != null) {     // 단과대학은 선택 — 전달되지 않으면(null) 기존 값을 유지한다
            this.college = college;
        }
        if (major != null) {       // 전공은 선택 — 전달되지 않으면(null) 기존 값을 유지한다
            this.major = major;
        }
    }

    /**
     * 학년을 바꾼다 — 이름·단과대학·전공은 건드리지 않는다(학기 정보 확인의 학년 올림은 확인하지 않은 정보를 바꾸지 않는다).
     * 값이 실제로 바뀔 때만 바꾼 시각을 남긴다 — 수정 창은 늘 학년을 함께 보내므로, 같은 학년 저장이 시각을 찍으면
     * 1~2월에 전공만 고친 회원까지 3월 제안을 잃는다. @DynamicUpdate 라 바뀐 칼럼만 UPDATE 된다.
     */
    public void changeGrade(Grade grade, Instant now) {
        if (this.grade == grade) {
            return;
        }
        this.grade = grade;
        this.gradeChangedAt = now;
    }

    /** 비밀번호 해시를 교체한다. 인코딩은 호출 측(서비스)에서 책임진다. */
    public void changePassword(String newPasswordHash) {
        this.passwordHash = newPasswordHash;
    }

    /** 현재 phone 이 MO 인증을 통과한 번호임을 확정한다 — signup(및 번호 변경)에서만 호출한다. */
    public void markPhoneVerified(LocalDateTime verifiedAt) {
        this.phoneVerifiedAt = verifiedAt;
    }

    /**
     * MO 재인증을 통과한 새 번호로 교체하고 인증 시각을 갱신한다 (spec §7.5).
     * 같은 번호 재인증(소급 인증)도 이 메서드를 그대로 쓴다 — phone 값은 같고 verifiedAt 만 갱신된다.
     */
    public void changePhone(String newPhone, LocalDateTime verifiedAt) {
        this.phone = newPhone;
        markPhoneVerified(verifiedAt);
    }
}
