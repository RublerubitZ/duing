package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyDonation;
import com.duing.domain.assembly.entity.AssemblyDonationCategory;
import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.LocalDateTime;
import java.util.List;

/** 후원 한 건. 관리자 메모는 관리자 조회에만 싣는다 — 공개 조회에서는 이름도 나오지 않는다. */
public record AssemblyDonationQuery(
        Long id, String title, String donor, List<AssemblyDonationCategory> categories, String content, String period,
        String pickupPlace, String pickupTime, String pickupMethod, String caution, String story,
        AssemblyDonationStatus status, String sourceUrl, String inquiryUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL) String adminMemo, boolean visible, LocalDateTime updatedAt) {

    public static AssemblyDonationQuery forPublic(AssemblyDonation donation) {
        return of(donation, null);
    }

    public static AssemblyDonationQuery forAdmin(AssemblyDonation donation) {
        return of(donation, donation.getAdminMemo());
    }

    private static AssemblyDonationQuery of(AssemblyDonation donation, String adminMemo) {
        return new AssemblyDonationQuery(donation.getId(), donation.getTitle(), donation.getDonor(), donation.getCategories(),
                donation.getContent(), donation.getPeriod(), donation.getPickupPlace(), donation.getPickupTime(),
                donation.getPickupMethod(), donation.getCaution(), donation.getStory(), donation.getStatus(),
                donation.getSourceUrl(), donation.getInquiryUrl(), adminMemo, donation.isVisible(),
                AssemblyTimes.toKst(donation.getUpdatedAt()));
    }
}
