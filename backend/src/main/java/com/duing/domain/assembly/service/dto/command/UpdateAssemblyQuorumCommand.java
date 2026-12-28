package com.duing.domain.assembly.service.dto.command;

public record UpdateAssemblyQuorumCommand(
        int current, Integer target, int expectedCurrent, Integer expectedTarget, Long adminId) {
}
