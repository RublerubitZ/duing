package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyPrepaid;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssemblyPrepaidRepository extends JpaRepository<AssemblyPrepaid, Long> {

    List<AssemblyPrepaid> findAllByOrderByIdAsc();
}
