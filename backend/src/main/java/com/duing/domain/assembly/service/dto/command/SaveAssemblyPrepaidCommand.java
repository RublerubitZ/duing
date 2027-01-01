package com.duing.domain.assembly.service.dto.command;

public record SaveAssemblyPrepaidCommand(
        String store, String item, int totalQuantity, int remainingQuantity, String usageGuide, boolean visible) {
}
