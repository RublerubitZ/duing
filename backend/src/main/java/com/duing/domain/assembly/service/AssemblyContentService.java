package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import com.duing.domain.assembly.entity.AssemblyPostType;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyDonationCommand;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyPrepaidCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyQuorumCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblySponsorshipCommand;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;

/** 총회 안내·정족수·선결제·후원·후원 목록·공지·FAQ. */
public interface AssemblyContentService {

    AssemblyOverviewQuery getPublic();

    AdminAssemblyQuery getAdmin();

    void updateInfo(UpdateAssemblyInfoCommand command);

    void updateQuorum(UpdateAssemblyQuorumCommand command);

    void updateSponsorship(UpdateAssemblySponsorshipCommand command);

    Long createPrepaid(SaveAssemblyPrepaidCommand command);

    void updatePrepaid(Long prepaidId, SaveAssemblyPrepaidCommand command);

    void deletePrepaid(Long prepaidId);

    Long createPost(AssemblyPostType type, String title, String body, boolean visible);

    void updatePost(Long postId, String title, String body, boolean visible);

    void deletePost(Long postId);

    Long createDonation(SaveAssemblyDonationCommand command);

    void updateDonation(Long donationId, SaveAssemblyDonationCommand command);

    /** 상태만 바꾼다 — 다른 관리자가 고치던 내용을 되돌리지 않는다. */
    void changeDonationStatus(Long donationId, AssemblyDonationStatus status);

    void deleteDonation(Long donationId);
}
