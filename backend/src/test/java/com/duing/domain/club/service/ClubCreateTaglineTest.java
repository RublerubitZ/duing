package com.duing.domain.club.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubCreateTaglineTest extends IntegrationTestBase {

    @Autowired ClubService clubService;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;

    @Test
    @DisplayName("동아리를 만들 때 넘긴 한 줄 소개가 저장된다")
    void createStoresTagline() {
        User leader = userRepository.save(UserFixture.unique());

        Long clubId = clubService.create(new CreateClubCommand("한줄소개동아리", ClubCategory.ACADEMIC, "학술", "설명",
                null, leader.getId(), true, null, null, "함께 코딩해요"));

        assertThat(clubRepository.findById(clubId).orElseThrow().getTagline()).isEqualTo("함께 코딩해요");
    }

    @Test
    @DisplayName("한 줄 소개를 넘기지 않는 기존 경로는 비어 있는 채로 만든다")
    void createWithoutTaglineKeepsNull() {
        User leader = userRepository.save(UserFixture.unique());

        Long clubId = clubService.create(new CreateClubCommand("한줄소개없는동아리", ClubCategory.ACADEMIC, null,
                "설명", null, leader.getId(), false, College.IT_ENGINEERING, null, null));

        assertThat(clubRepository.findById(clubId).orElseThrow().getTagline()).isNull();
    }
}
