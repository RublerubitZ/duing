package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyPost;
import java.time.LocalDateTime;

public record AssemblyPostQuery(Long id, String title, String body, boolean visible, LocalDateTime createdAt,
                                LocalDateTime updatedAt) {

    public static AssemblyPostQuery from(AssemblyPost post) {
        return new AssemblyPostQuery(post.getId(), post.getTitle(), post.getBody(), post.isVisible(),
                AssemblyTimes.toKst(post.getCreatedAt()), AssemblyTimes.toKst(post.getUpdatedAt()));
    }
}
