package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import java.time.LocalDateTime;
import java.util.List;

public record AdminTaxiPotQuery(Long id, String origin, String destination, String direction, String transport,
                                LocalDateTime departAt, Integer fare, String note, String status, int currentMembers, String openChatUrl, String closeReason, LocalDateTime createdAt,
                                List<AdminTaxiPotMemberQuery> members) {

    public static AdminTaxiPotQuery of(AssemblyTaxiPot pot, List<AdminTaxiPotMemberQuery> members) {
        return new AdminTaxiPotQuery(pot.getId(), pot.getOrigin(), pot.getDestination(), pot.getDirection().name(),
                pot.getTransport().name(), pot.getDepartAt(), pot.getFare(), pot.getNote(), pot.getStatus().name(), pot.currentMembers(), pot.getOpenChatUrl(), pot.getCloseReason(),
                AssemblyTimes.toKst(pot.getCreatedAt()), members);
    }
}
