package com.duing.domain.clubregistration.service.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ClubRegistrationAdvisor(String name, String department) {
}
