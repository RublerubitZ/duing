package com.duing.domain.assembly.service.dto.command;

import com.duing.domain.assembly.entity.AssemblyPhotoKind;

public record AssemblyPhotoCommand(AssemblyPhotoKind kind, String contentType, byte[] content) {
}
