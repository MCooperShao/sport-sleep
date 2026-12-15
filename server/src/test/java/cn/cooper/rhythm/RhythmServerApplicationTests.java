package cn.cooper.rhythm;

import cn.cooper.rhythm.auth.AppUserRepository;
import cn.cooper.rhythm.auth.AuthSessionRepository;
import cn.cooper.rhythm.auth.CaptchaService;
import cn.cooper.rhythm.sync.HealthRecordRepository;
import cn.cooper.rhythm.sync.SyncStateRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class RhythmServerApplicationTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired HealthRecordRepository records;
    @Autowired SyncStateRepository states;
    @Autowired AuthSessionRepository sessions;
    @Autowired AppUserRepository users;
    @Autowired CaptchaService captchaService;

    @BeforeEach
    void clean() {
        sessions.deleteAll();
        records.deleteAll();
        states.deleteAll();
    }

    @Test
    void healthAndInvalidLoginAreHandled() throws Exception {
        mvc.perform(get("/api/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ok"));
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"cooper\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        mvc.perform(get("/api/sync")).andExpect(status().isUnauthorized());
    }

    @Test
    void loginPushPullUpdateAndDeleteWork() throws Exception {
        String token = login();
        ObjectNode run = record("run_test_1", "2026-12-01");
        run.put("distanceKm", 5.0);
        ObjectNode sleep = record("sleep_test_1", "2026-12-02");
        sleep.put("durationMin", 420);

        mvc.perform(post("/api/sync").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("changes", mapper.createArrayNode()
                                .add(change("run", run.get("id").asText(), false, run))
                                .add(change("sleep", sleep.get("id").asText(), false, sleep))))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)))
                .andExpect(jsonPath("$.serverRevision").value(2));

        mvc.perform(get("/api/sync?since=0").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)))
                .andExpect(jsonPath("$.hasMore").value(false))
                .andExpect(jsonPath("$.nextCursor").value(2));
        mvc.perform(get("/api/sync?since=1").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(1)))
                .andExpect(jsonPath("$.changes[0].kind").value("sleep"));

        run.put("distanceKm", 6.0);
        mvc.perform(post("/api/sync").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("changes", mapper.createArrayNode()
                                .add(change("run", run.get("id").asText(), false, run))
                                .add(change("sleep", sleep.get("id").asText(), true, null))))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serverRevision").value(4));

        mvc.perform(get("/api/sync?since=2").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)))
                .andExpect(jsonPath("$.changes[0].record.distanceKm").value(6.0))
                .andExpect(jsonPath("$.changes[1].deleted").value(true))
                .andExpect(jsonPath("$.changes[1].record").doesNotExist());

        ObjectNode invalid = record("bad_date", "not-a-date");
        mvc.perform(post("/api/sync").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("changes", mapper.createArrayNode()
                                .add(change("run", "bad_date", false, invalid))))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_RECORD_DATE"));
    }

    @Test
    void paginationAndBackupReplacementWork() throws Exception {
        String token = login();
        for (int index = 0; index < 3; index++) {
            ObjectNode run = record("run_" + index, "2026-12-0" + (index + 1));
            mvc.perform(post("/api/sync").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                            .content(mapper.writeValueAsString(mapper.createObjectNode().set("changes", mapper.createArrayNode()
                                    .add(change("run", run.get("id").asText(), false, run))))))
                    .andExpect(status().isOk());
        }
        mvc.perform(get("/api/sync?since=0").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)))
                .andExpect(jsonPath("$.hasMore").value(true))
                .andExpect(jsonPath("$.nextCursor").value(2));
        mvc.perform(get("/api/sync?since=2").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(1)))
                .andExpect(jsonPath("$.hasMore").value(false));

        ObjectNode backup = mapper.createObjectNode();
        backup.set("runs", mapper.createArrayNode().add(record("imported_run", "2026-11-01")));
        backup.set("sleepDays", mapper.createArrayNode().add(record("imported_sleep", "2026-11-02")));
        mvc.perform(post("/api/import?replaceAll=true").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(backup)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runs").value(1))
                .andExpect(jsonPath("$.sleepDays").value(1))
                .andExpect(jsonPath("$.serverRevision", notNullValue()));

        mvc.perform(get("/api/sync?since=0").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)));
        mvc.perform(get("/api/sync?since=2").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(2)));
    }

    @Test
    void registrationUsesOneTimeCaptchaAndCreatesIndependentAccount() throws Exception {
        mvc.perform(get("/api/auth/captcha"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", notNullValue()))
                .andExpect(jsonPath("$.image", notNullValue()))
                .andExpect(jsonPath("$.expiresAt", notNullValue()))
                .andExpect(jsonPath("$.code").doesNotExist());

        ObjectNode invalid = registration("new_user", "new_user@example.com", "safe-password", "missing", "ABCD");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(invalid)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_CAPTCHA"));

        CaptchaService.Captcha captcha = captchaService.issue("integration-test");
        ObjectNode request = registration("new_user", "new_user@example.com", "safe-password", captcha.getId(), captcha.getCode());
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token", notNullValue()))
                .andExpect(jsonPath("$.user.username").value("new_user"))
                .andExpect(jsonPath("$.user.email").value("new_user@example.com"));

        CaptchaService.Captcha reused = captchaService.issue("integration-test");
        ObjectNode duplicate = registration("new_user", "new_user@example.com", "safe-password", reused.getId(), reused.getCode());
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(duplicate)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_EXISTS"));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"new_user\",\"password\":\"safe-password\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token", notNullValue()));
    }

    private ObjectNode registration(String username, String email, String password, String captchaId, String captchaCode) {
        ObjectNode value = mapper.createObjectNode();
        value.put("username", username);
        value.put("email", email);
        value.put("password", password);
        value.put("captchaId", captchaId);
        value.put("captchaCode", captchaCode);
        return value;
    }

    private String login() throws Exception {
        String response = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"cooper\",\"password\":\"test-password\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token", notNullValue()))
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(response).get("token").asText();
    }

    private String bearer(String token) { return "Bearer " + token; }

    private ObjectNode record(String id, String date) {
        ObjectNode value = mapper.createObjectNode();
        value.put("id", id);
        value.put("date", date);
        value.put("source", "integration-test");
        return value;
    }

    private JsonNode change(String kind, String id, boolean deleted, JsonNode record) {
        ObjectNode value = mapper.createObjectNode();
        value.put("kind", kind);
        value.put("id", id);
        value.put("deleted", deleted);
        if (record != null) value.set("record", record);
        return value;
    }
}
