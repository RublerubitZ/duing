package com.duing.domain.assembly.service.dto.query;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.util.List;

public record AdminAssemblyQuery(@JsonUnwrapped AssemblyOverviewQuery overview,
                                 List<AssemblyQuorumHistoryQuery> quorumHistory) {
}
