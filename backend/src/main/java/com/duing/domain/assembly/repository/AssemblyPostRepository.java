package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyPost;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssemblyPostRepository extends JpaRepository<AssemblyPost, Long> {

    List<AssemblyPost> findAllByOrderByIdAsc();
}
