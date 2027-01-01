package com.duing.domain.assembly.entity;

import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblySponsorshipCommand;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;

/**
 * 총회 안내·정족수·후원 한 행({@link #SINGLETON_ID}).
 *
 * <p>{@code @DynamicUpdate} 는 필수다 — 안내를 고치는 동안 다른 관리자가 정족수를 바꾸면, 전 컬럼 UPDATE 가 옛 정족수로 되돌린다.
 */
@Getter
@Entity
@DynamicUpdate
@Table(name = "assembly_info")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyInfo {

    public static final long SINGLETON_ID = 1L;

    @Id                                          private Long id;
    @Column(length = 120)                        private String slogan;
    @Column(length = 500)                        private String message;
    @Column(name = "starts_at")                  private LocalDateTime startsAt;
    @Column(name = "entry_starts_at")            private LocalDateTime entryStartsAt;
    @Column(length = 120)                        private String place;
    @Column(length = 300)                        private String eligibility;
    /** 안건을 줄바꿈으로 이어 둔다. */
    @Column(columnDefinition = "TEXT")           private String agenda;
    @Column(name = "entry_guide", columnDefinition = "TEXT") private String entryGuide;
    @Column(name = "quorum_current", nullable = false) private int quorumCurrent;
    @Column(name = "quorum_target")              private Integer quorumTarget;
    @Column(name = "quorum_updated_at")          private Instant quorumUpdatedAt;
    @Column(name = "sponsor_title", length = 120) private String sponsorTitle;
    @Column(name = "sponsor_body", columnDefinition = "TEXT") private String sponsorBody;
    @Column(name = "sponsor_current_amount", nullable = false) private long sponsorCurrentAmount;
    @Column(name = "sponsor_target_amount")      private Long sponsorTargetAmount;
    @Column(name = "sponsor_count")              private Integer sponsorCount;
    @Column(name = "sponsor_updated_at")         private Instant sponsorUpdatedAt;

    /** 아직 아무것도 입력하지 않은 상태 — 저장하지 않고 조회 응답에만 쓴다. */
    public static AssemblyInfo empty() {
        AssemblyInfo info = new AssemblyInfo();
        info.id = SINGLETON_ID;
        return info;
    }

    public void updateInfo(UpdateAssemblyInfoCommand command) {
        this.slogan = blankToNull(command.slogan());
        this.message = blankToNull(command.message());
        this.startsAt = command.startsAt();
        this.entryStartsAt = command.entryStartsAt();
        this.place = blankToNull(command.place());
        this.eligibility = blankToNull(command.eligibility());
        this.agenda = blankToNull(String.join("\n", command.agenda().stream()
                .map(item -> item.replaceAll("\\R", " ").trim())
                .filter(item -> !item.isEmpty())
                .toList()));
        this.entryGuide = blankToNull(command.entryGuide());
    }

    public void updateSponsorship(UpdateAssemblySponsorshipCommand command, Instant now) {
        this.sponsorTitle = blankToNull(command.title());
        this.sponsorBody = blankToNull(command.body());
        this.sponsorCurrentAmount = command.currentAmount();
        this.sponsorTargetAmount = command.targetAmount();
        this.sponsorCount = command.sponsorCount();
        this.sponsorUpdatedAt = now;
    }

    public List<String> agendaItems() {
        return agenda == null ? List.of() : agenda.lines().toList();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
