package com.duing.domain.clubevent.service;

import com.duing.domain.clubevent.controller.dto.response.AdminClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.ClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.ClubEventDetailResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventDetailResponse;
import com.duing.domain.clubevent.service.dto.command.CreateClubEventCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import java.time.LocalDate;
import java.util.List;

public interface ClubEventService {
    Long create(CreateClubEventCommand command);
    void update(UpdateClubEventCommand command);
    void delete(Long clubId, Long eventId);
    List<ClubEventCardResponse> listWindow(Long clubId, LocalDate from, LocalDate to, boolean managerView);
    List<AdminClubEventCardResponse> listWindowForAdmin(LocalDate from, LocalDate to);
    List<AdminClubEventCardResponse> listWindowForMyClubs(Long userId, LocalDate from, LocalDate to);
    ClubEventDetailResponse getDetail(Long clubId, Long eventId, boolean managerView);
    List<PublicClubEventCardResponse> listPublicWindow(LocalDate from, LocalDate to);
    PublicClubEventDetailResponse getPublicDetail(Long eventId);

    void removeAllOnClubClosure(Long clubId);
}
