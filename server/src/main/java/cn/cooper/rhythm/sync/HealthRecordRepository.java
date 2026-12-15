package cn.cooper.rhythm.sync;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface HealthRecordRepository extends JpaRepository<HealthRecordEntity, Long> {
    Optional<HealthRecordEntity> findByUserIdAndKindAndRecordId(Long userId, RecordKind kind, String recordId);
    java.util.List<HealthRecordEntity> findByUserIdAndRevisionGreaterThanOrderByRevisionAsc(Long userId, long revision, org.springframework.data.domain.Pageable pageable);
    java.util.List<HealthRecordEntity> findAllByUserId(Long userId);
}
