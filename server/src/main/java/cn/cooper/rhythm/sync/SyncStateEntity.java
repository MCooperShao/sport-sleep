package cn.cooper.rhythm.sync;

import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.Id;
import javax.persistence.Table;

@Entity
@Table(name = "sync_state")
public class SyncStateEntity {
    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(nullable = false)
    private long revision;

    protected SyncStateEntity() {}

    public SyncStateEntity(Long userId) {
        this.userId = userId;
        this.revision = 0;
    }

    public Long getUserId() { return userId; }
    public long getRevision() { return revision; }
    public long nextRevision() { return ++revision; }
}
