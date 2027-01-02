package com.duing.domain.clubevent.service;

import com.duing.domain.clubevent.controller.dto.response.AdminPublicEventResponse;
import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import com.duing.domain.clubevent.service.dto.command.DeletePublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.command.EditPublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.query.AdminPublicEventSearchCondition;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface AdminPublicEventService {
    Page<AdminPublicEventResponse> search(AdminPublicEventSearchCondition condition, Pageable pageable);
    void edit(EditPublicEventByAdminCommand command);
    void changeHidden(ChangePublicEventHiddenCommand command);
    void delete(DeletePublicEventByAdminCommand command);
}
