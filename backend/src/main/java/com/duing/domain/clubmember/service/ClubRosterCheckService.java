package com.duing.domain.clubmember.service;

import com.duing.domain.clubmember.service.dto.command.RecordRosterCheckCommand;
import com.duing.domain.clubmember.service.dto.query.RosterCheckStatusQuery;

public interface ClubRosterCheckService {

    RosterCheckStatusQuery getStatus(Long clubId, Long requesterId);

    void record(RecordRosterCheckCommand command);
}
