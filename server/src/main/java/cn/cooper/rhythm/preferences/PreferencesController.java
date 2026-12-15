package cn.cooper.rhythm.preferences;

import cn.cooper.rhythm.auth.UserPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/preferences")
public class PreferencesController {
    private final PreferencesService preferences;

    public PreferencesController(PreferencesService preferences) {
        this.preferences = preferences;
    }

    @GetMapping
    public JsonNode get(@AuthenticationPrincipal UserPrincipal principal) {
        return preferences.get(principal.getId());
    }

    @PutMapping
    public JsonNode save(@AuthenticationPrincipal UserPrincipal principal, @RequestBody JsonNode payload) {
        return preferences.save(principal.getId(), payload);
    }
}
