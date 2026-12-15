package cn.cooper.rhythm.sync;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import javax.persistence.LockModeType;
import java.util.Optional;

public interface SyncStateRepository extends JpaRepository<SyncStateEntity, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select state from SyncStateEntity state where state.userId = :userId")
    Optional<SyncStateEntity> findForUpdate(@Param("userId") Long userId);
}
