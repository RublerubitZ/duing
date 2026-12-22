package com.duing.domain.club.recommendation.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import org.springframework.test.util.ReflectionTestUtils;

/** 저장하지 않은 동아리로 {@link ClubProfile} 을 만든다. */
final class ClubProfiles {

    private ClubProfiles() {
    }

    static ClubProfile profile(long clubId, String name, String description) {
        return ClubProfile.of(club(clubId, name, description));
    }

    static Club club(long clubId, String name, String description) {
        Club club = Club.create(name, ClubCategory.HOBBY, null, description, null);
        ReflectionTestUtils.setField(club, "id", clubId);
        return club;
    }
}
