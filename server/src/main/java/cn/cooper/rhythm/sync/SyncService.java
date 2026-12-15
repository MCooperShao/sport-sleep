package cn.cooper.rhythm.sync;

import cn.cooper.rhythm.common.ApiException;
import cn.cooper.rhythm.config.AppProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
public class SyncService {
    private static final int MAX_IMPORT_RECORDS = 20000;
    private static final int MAX_RECORD_BYTES = 131072;
    private final HealthRecordRepository records;
    private final SyncStateRepository states;
    private final ObjectMapper objectMapper;
    private final AppProperties properties;

    public SyncService(HealthRecordRepository records, SyncStateRepository states, ObjectMapper objectMapper, AppProperties properties) {
        this.records = records;
        this.states = states;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Transactional(readOnly = true)
    public SyncContracts.PullResponse pull(Long userId, long since) {
        if (since < 0) throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CURSOR", "同步游标不能小于 0");
        long serverRevision = states.findById(userId).map(SyncStateEntity::getRevision).orElse(0L);
        int pageSize = properties.getSync().getPageSize();
        List<HealthRecordEntity> found = records.findByUserIdAndRevisionGreaterThanOrderByRevisionAsc(
                userId, since, PageRequest.of(0, pageSize + 1));
        boolean hasMore = found.size() > pageSize;
        List<HealthRecordEntity> page = hasMore ? new ArrayList<HealthRecordEntity>(found.subList(0, pageSize)) : found;
        List<SyncContracts.ChangeView> changes = new ArrayList<SyncContracts.ChangeView>();
        long nextCursor = since;
        for (HealthRecordEntity record : page) {
            changes.add(toView(record));
            nextCursor = record.getRevision();
        }
        return new SyncContracts.PullResponse(changes, nextCursor, serverRevision, hasMore);
    }

    @Transactional
    public SyncContracts.PushResponse push(Long userId, List<SyncContracts.ChangeInput> inputs) {
        if (inputs.size() > properties.getSync().getMaxBatchSize()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "BATCH_TOO_LARGE", "每批最多同步 200 条记录");
        }
        SyncStateEntity state = lockedState(userId);
        List<SyncContracts.ChangeView> changes = new ArrayList<SyncContracts.ChangeView>();
        for (SyncContracts.ChangeInput input : inputs) {
            changes.add(apply(userId, state, input.getKind(), input.getId(), input.isDeleted(), input.getRecord()));
        }
        states.save(state);
        return new SyncContracts.PushResponse(changes, state.getRevision());
    }

    @Transactional
    public SyncContracts.ImportResponse importBackup(Long userId, JsonNode backup, boolean replaceAll) {
        JsonNode runs = backup == null ? null : backup.get("runs");
        JsonNode sleepDays = backup == null ? null : backup.get("sleepDays");
        if (runs == null || !runs.isArray() || sleepDays == null || !sleepDays.isArray()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BACKUP", "备份必须包含 runs 和 sleepDays 数组");
        }
        int total = runs.size() + sleepDays.size();
        if (total > MAX_IMPORT_RECORDS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "BACKUP_TOO_LARGE", "单次最多导入 20000 条记录");
        }

        SyncStateEntity state = lockedState(userId);
        Set<String> importedRunIds = idsOf(runs);
        Set<String> importedSleepIds = idsOf(sleepDays);
        if (replaceAll) {
            for (HealthRecordEntity existing : records.findAllByUserId(userId)) {
                Set<String> incoming = existing.getKind() == RecordKind.RUN ? importedRunIds : importedSleepIds;
                if (!existing.isDeleted() && !incoming.contains(existing.getRecordId())) {
                    apply(userId, state, existing.getKind().jsonValue(), existing.getRecordId(), true, null);
                }
            }
        }
        for (JsonNode record : runs) {
            apply(userId, state, "run", requiredText(record, "id"), false, record);
        }
        for (JsonNode record : sleepDays) {
            apply(userId, state, "sleep", requiredText(record, "id"), false, record);
        }
        states.save(state);
        return new SyncContracts.ImportResponse(state.getRevision(), runs.size(), sleepDays.size());
    }

    private SyncContracts.ChangeView apply(Long userId, SyncStateEntity state, String kindValue, String recordId, boolean deleted, JsonNode payload) {
        RecordKind kind;
        try {
            kind = RecordKind.parse(kindValue);
        } catch (IllegalArgumentException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECORD_KIND", "记录类型只能是 run 或 sleep");
        }
        if (recordId == null || recordId.trim().isEmpty() || recordId.length() > 128) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECORD_ID", "记录 ID 不能为空且不能超过 128 个字符");
        }
        HealthRecordEntity entity = records.findByUserIdAndKindAndRecordId(userId, kind, recordId)
                .orElseGet(() -> new HealthRecordEntity(userId, kind, recordId));
        if (deleted) {
            if (entity.getPayload() == null) entity.setPayload("{}");
            entity.setDeleted(true);
        } else {
            JsonNode valid = validateRecord(recordId, payload);
            try {
                entity.setPayload(objectMapper.writeValueAsString(valid));
            } catch (JsonProcessingException exception) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECORD", "记录 JSON 无法保存");
            }
            entity.setRecordDate(valid.get("date").asText());
            entity.setDeleted(false);
        }
        entity.setRevision(state.nextRevision());
        entity.setUpdatedAt(Instant.now());
        records.save(entity);
        return toView(entity);
    }

    private JsonNode validateRecord(String recordId, JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECORD", "非删除记录必须包含 JSON 对象");
        }
        if (!recordId.equals(requiredText(payload, "id"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "RECORD_ID_MISMATCH", "记录 ID 与内容不一致");
        }
        String date = requiredText(payload, "date");
        try {
            LocalDate.parse(date);
        } catch (DateTimeParseException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECORD_DATE", "记录日期必须是 YYYY-MM-DD");
        }
        if (payload.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_RECORD_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "RECORD_TOO_LARGE", "单条记录不能超过 128 KiB");
        }
        return payload;
    }

    private String requiredText(JsonNode value, String field) {
        JsonNode item = value == null ? null : value.get(field);
        if (item == null || !item.isTextual() || item.asText().trim().isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_RECORD_FIELD", "记录缺少有效字段：" + field);
        }
        return item.asText();
    }

    private Set<String> idsOf(JsonNode records) {
        Set<String> ids = new HashSet<String>();
        for (JsonNode record : records) ids.add(requiredText(record, "id"));
        return ids;
    }

    private SyncStateEntity lockedState(Long userId) {
        SyncStateEntity state = states.findForUpdate(userId).orElse(null);
        if (state == null) {
            state = states.saveAndFlush(new SyncStateEntity(userId));
        }
        return state;
    }

    private SyncContracts.ChangeView toView(HealthRecordEntity entity) {
        JsonNode payload = null;
        if (!entity.isDeleted()) {
            try {
                payload = objectMapper.readTree(entity.getPayload());
            } catch (JsonProcessingException exception) {
                throw new IllegalStateException("Stored record JSON is invalid", exception);
            }
        }
        return new SyncContracts.ChangeView(entity.getKind().jsonValue(), entity.getRecordId(), entity.isDeleted(),
                entity.getRevision(), entity.getUpdatedAt().toString(), payload);
    }
}
