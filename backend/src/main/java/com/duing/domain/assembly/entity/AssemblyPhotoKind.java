package com.duing.domain.assembly.entity;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum AssemblyPhotoKind {
    STUDENT_CARD("학생증"), RECEIPT("영수증"), VENUE("총회 현장");

    private final String label;
}
