package com.duing.domain.assembly.service.dto.command;

public record UpdateAssemblySponsorshipCommand(
        String title, String body, long currentAmount, Long targetAmount, Integer sponsorCount) {
}
