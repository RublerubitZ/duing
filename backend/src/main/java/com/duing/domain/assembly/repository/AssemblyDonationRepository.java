package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyDonation;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssemblyDonationRepository extends JpaRepository<AssemblyDonation, Long> {

    List<AssemblyDonation> findAllByOrderByIdAsc();
}
