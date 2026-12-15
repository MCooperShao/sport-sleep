package cn.cooper.rhythm.preferences;

import cn.cooper.rhythm.common.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;

@Service
public class PreferencesService {
    private static final int MAX_PREFERENCE_BYTES = 16384;
    private final UserPreferencesRepository repository;
    private final ObjectMapper objectMapper;

    public PreferencesService(UserPreferencesRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public JsonNode get(Long userId) {
        return repository.findById(userId).map(entity -> read(entity.getPayload())).orElseGet(objectMapper::createObjectNode);
    }

    @Transactional
    public JsonNode save(Long userId, JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PREFERENCES", "偏好设置必须是 JSON 对象");
        }
        if (payload.toString().getBytes(StandardCharsets.UTF_8).length > MAX_PREFERENCE_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "PREFERENCES_TOO_LARGE", "偏好设置不能超过 16 KiB");
        }
        UserPreferencesEntity entity = repository.findById(userId).orElse(null);
        if (entity == null) entity = new UserPreferencesEntity(userId, "{}", Instant.now());
        try {
            entity.setPayload(objectMapper.writeValueAsString(payload));
        } catch (JsonProcessingException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PREFERENCES", "偏好设置无法保存");
        }
        entity.setUpdatedAt(Instant.now());
        repository.save(entity);
        return payload;
    }

    private JsonNode read(String payload) {
        try {
            return objectMapper.readTree(payload);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Stored preferences JSON is invalid", exception);
        }
    }
}
