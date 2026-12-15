package cn.cooper.rhythm.sync;

import cn.cooper.rhythm.auth.UserPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.validation.Valid;
import javax.validation.constraints.Min;

@RestController
@RequestMapping("/api")
@Validated
public class SyncController {
    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @GetMapping("/sync")
    public SyncContracts.PullResponse pull(@AuthenticationPrincipal UserPrincipal principal,
                                           @RequestParam(defaultValue = "0") @Min(0) long since) {
        return syncService.pull(principal.getId(), since);
    }

    @PostMapping("/sync")
    public SyncContracts.PushResponse push(@AuthenticationPrincipal UserPrincipal principal,
                                           @Valid @RequestBody SyncContracts.PushRequest request) {
        return syncService.push(principal.getId(), request.getChanges());
    }

    @PostMapping("/import")
    public SyncContracts.ImportResponse importBackup(@AuthenticationPrincipal UserPrincipal principal,
                                                     @RequestBody JsonNode backup,
                                                     @RequestParam(defaultValue = "false") boolean replaceAll) {
        return syncService.importBackup(principal.getId(), backup, replaceAll);
    }
}
