package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyPostType;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyPrepaidCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyQuorumCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblySponsorshipCommand;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;

/** 총회 안내·정족수·선결제·후원·공지·FAQ. */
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
}
