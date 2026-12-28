package com.duing.domain.assembly.entity;

import com.duing.domain.assembly.service.dto.command.SaveAssemblyDonationCommand;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 운영자가 에브리타임 게시글을 보고 옮겨 적은 후원 한 건. 같은 후원자의 후속 안내는 새 행이 아니라 이 행에 덧붙인다. */
@Getter
@Entity
@Table(name = "assembly_donation")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyDonation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 120)               private String title;
    @Column(length = 120)                                 private String donor;
    // 한 건이 여러 분류일 수 있다(간식 + 방한용품). 분류로 조회하지 않아 쉼표로 잇는다.
    @Column(nullable = false, length = 60)                private String categories;
    @Column(nullable = false, columnDefinition = "TEXT")  private String content;
    // 일시는 '소진 시까지'처럼 시각으로 적을 수 없는 원문이 많아 글로 둔다.
    @Column(length = 200)                                 private String period;
    @Column(name = "pickup_place", length = 200)          private String pickupPlace;
    @Column(name = "pickup_time", length = 200)           private String pickupTime;
    @Column(name = "pickup_method", length = 500)         private String pickupMethod;
    @Column(columnDefinition = "TEXT")                    private String caution;
    @Column(columnDefinition = "TEXT")                    private String story;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)                private AssemblyDonationStatus status;
    @Column(name = "source_url", length = 500)            private String sourceUrl;
    @Column(name = "inquiry_url", length = 500)           private String inquiryUrl;
    @Column(name = "admin_memo", length = 1000)           private String adminMemo;
    @Column(nullable = false)                             private boolean visible;
    @Column(name = "updated_at", nullable = false)        private Instant updatedAt;

    public static AssemblyDonation create(SaveAssemblyDonationCommand command, Instant now) {
        AssemblyDonation donation = new AssemblyDonation();
        donation.update(command, now);
        return donation;
    }

    public void update(SaveAssemblyDonationCommand command, Instant now) {
        this.title = command.title().trim();
        this.donor = trimToNull(command.donor());
        this.categories = command.categories().stream().distinct().sorted()
                .map(Enum::name).collect(Collectors.joining(","));
        this.content = command.content().trim();
        this.period = trimToNull(command.period());
        this.pickupPlace = trimToNull(command.pickupPlace());
        this.pickupTime = trimToNull(command.pickupTime());
        this.pickupMethod = trimToNull(command.pickupMethod());
        this.caution = trimToNull(command.caution());
        this.story = trimToNull(command.story());
        this.sourceUrl = trimToNull(command.sourceUrl());
        this.inquiryUrl = trimToNull(command.inquiryUrl());
        this.adminMemo = trimToNull(command.adminMemo());
        this.visible = command.visible();
        changeStatus(command.status(), now);
    }

    public void changeStatus(AssemblyDonationStatus status, Instant now) {
        this.status = status;
        this.updatedAt = now;
    }

    public List<AssemblyDonationCategory> getCategories() {
        return Arrays.stream(categories.split(",")).map(AssemblyDonationCategory::valueOf).toList();
    }

    private static String trimToNull(String text) {
        return text == null || text.isBlank() ? null : text.trim();
    }
}
