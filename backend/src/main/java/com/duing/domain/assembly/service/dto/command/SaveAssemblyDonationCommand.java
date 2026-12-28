package com.duing.domain.assembly.service.dto.command;

import com.duing.domain.assembly.entity.AssemblyDonationCategory;
import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import java.util.List;

public record SaveAssemblyDonationCommand(
        String title, String donor, List<AssemblyDonationCategory> categories, String content, String period,
        String pickupPlace, String pickupTime, String pickupMethod, String caution, String story,
        AssemblyDonationStatus status, String sourceUrl, String inquiryUrl, String adminMemo, boolean visible) {
}
