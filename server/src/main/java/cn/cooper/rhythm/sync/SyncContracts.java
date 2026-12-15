package cn.cooper.rhythm.sync;

import com.fasterxml.jackson.databind.JsonNode;

import javax.validation.Valid;
import javax.validation.constraints.NotBlank;
import javax.validation.constraints.NotEmpty;
import javax.validation.constraints.NotNull;
import java.util.ArrayList;
import java.util.List;

public final class SyncContracts {
    private SyncContracts() {}

    public static class ChangeInput {
        @NotBlank(message = "记录类型不能为空")
        private String kind;
        @NotBlank(message = "记录 ID 不能为空")
        private String id;
        private boolean deleted;
        private JsonNode record;

        public String getKind() { return kind; }
        public void setKind(String kind) { this.kind = kind; }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public boolean isDeleted() { return deleted; }
        public void setDeleted(boolean deleted) { this.deleted = deleted; }
        public JsonNode getRecord() { return record; }
        public void setRecord(JsonNode record) { this.record = record; }
    }

    public static class PushRequest {
        @NotEmpty(message = "同步内容不能为空")
        @Valid
        private List<ChangeInput> changes;

        public List<ChangeInput> getChanges() { return changes; }
        public void setChanges(List<ChangeInput> changes) { this.changes = changes; }
    }

    public static class ChangeView {
        private final String kind;
        private final String id;
        private final boolean deleted;
        private final long revision;
        private final String updatedAt;
        private final JsonNode record;

        public ChangeView(String kind, String id, boolean deleted, long revision, String updatedAt, JsonNode record) {
            this.kind = kind;
            this.id = id;
            this.deleted = deleted;
            this.revision = revision;
            this.updatedAt = updatedAt;
            this.record = record;
        }

        public String getKind() { return kind; }
        public String getId() { return id; }
        public boolean isDeleted() { return deleted; }
        public long getRevision() { return revision; }
        public String getUpdatedAt() { return updatedAt; }
        public JsonNode getRecord() { return record; }
    }

    public static class PullResponse {
        private final List<ChangeView> changes;
        private final long nextCursor;
        private final long serverRevision;
        private final boolean hasMore;

        public PullResponse(List<ChangeView> changes, long nextCursor, long serverRevision, boolean hasMore) {
            this.changes = changes;
            this.nextCursor = nextCursor;
            this.serverRevision = serverRevision;
            this.hasMore = hasMore;
        }

        public List<ChangeView> getChanges() { return changes; }
        public long getNextCursor() { return nextCursor; }
        public long getServerRevision() { return serverRevision; }
        public boolean isHasMore() { return hasMore; }
    }

    public static class PushResponse {
        private final List<ChangeView> changes;
        private final long serverRevision;

        public PushResponse(List<ChangeView> changes, long serverRevision) {
            this.changes = changes;
            this.serverRevision = serverRevision;
        }

        public List<ChangeView> getChanges() { return changes; }
        public long getServerRevision() { return serverRevision; }
    }

    public static class ImportResponse {
        private final long serverRevision;
        private final int runs;
        private final int sleepDays;

        public ImportResponse(long serverRevision, int runs, int sleepDays) {
            this.serverRevision = serverRevision;
            this.runs = runs;
            this.sleepDays = sleepDays;
        }

        public long getServerRevision() { return serverRevision; }
        public int getRuns() { return runs; }
        public int getSleepDays() { return sleepDays; }
    }
}
