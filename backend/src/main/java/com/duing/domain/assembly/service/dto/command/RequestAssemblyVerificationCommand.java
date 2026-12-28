package com.duing.domain.assembly.service.dto.command;

import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyTransport;
import java.util.List;

public record RequestAssemblyVerificationCommand(String name, String studentId, AssemblyRideDirection direction,
                                                 AssemblyTransport transport, List<AssemblyPhotoCommand> photos, String currentToken, String clientIp) {
}
