package com.duing.domain.assembly.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 총회 공지·FAQ. 본문은 순수 텍스트다. */
@Getter
@Entity
@Table(name = "assembly_post")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyPost {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)            private AssemblyPostType type;
    @Column(nullable = false, length = 120)           private String title;
    @Column(nullable = false, columnDefinition = "TEXT") private String body;
    @Column(nullable = false)                         private boolean visible;
    @Column(name = "created_at", nullable = false)    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)    private Instant updatedAt;

    public static AssemblyPost create(AssemblyPostType type, String title, String body, boolean visible, Instant now) {
        AssemblyPost post = new AssemblyPost();
        post.type = type;
        post.createdAt = now;
        post.update(title, body, visible, now);
        return post;
    }

    public void update(String title, String body, boolean visible, Instant now) {
        this.title = title.trim();
        this.body = body.trim();
        this.visible = visible;
        this.updatedAt = now;
    }
}
