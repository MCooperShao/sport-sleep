package cn.cooper.rhythm.auth;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.validation.Valid;
import javax.validation.constraints.Email;
import javax.validation.constraints.NotBlank;
import javax.validation.constraints.Pattern;
import javax.validation.constraints.Size;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;
    private final CaptchaService captchaService;

    public AuthController(AuthService authService, CaptchaService captchaService) {
        this.authService = authService;
        this.captchaService = captchaService;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@Valid @RequestBody LoginRequest request) {
        return auth(authService.login(request.getUsername(), request.getPassword()));
    }

    @GetMapping("/captcha")
    public Map<String, Object> captcha(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        CaptchaService.Captcha captcha = captchaService.issue(request.getRemoteAddr());
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("id", captcha.getId());
        result.put("image", captcha.getImage());
        result.put("expiresAt", captcha.getExpiresAt());
        return result;
    }

    @PostMapping("/register")
    public Map<String, Object> register(@Valid @RequestBody RegisterRequest request, HttpServletRequest httpRequest) {
        AuthService.LoginResult result = authService.register(request.getUsername(), request.getEmail(), request.getPassword(),
                request.getCaptchaId(), request.getCaptchaCode(), httpRequest.getRemoteAddr());
        return auth(result);
    }

    private Map<String, Object> auth(AuthService.LoginResult result) {
        Map<String, Object> response = new LinkedHashMap<String, Object>();
        response.put("token", result.getToken());
        response.put("tokenType", "Bearer");
        response.put("expiresAt", result.getExpiresAt());
        response.put("user", user(result.getUser()));
        return response;
    }

    @GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal UserPrincipal principal) {
        Map<String, Object> response = new LinkedHashMap<String, Object>();
        response.put("user", principal.getUsername());
        return response;
    }

    @PostMapping("/logout")
    public Map<String, Boolean> logout(@RequestHeader(value = "Authorization", required = false) String header) {
        String token = header != null && header.startsWith("Bearer ") ? header.substring(7).trim() : null;
        authService.logout(token);
        return java.util.Collections.singletonMap("ok", true);
    }

    private Map<String, Object> user(AppUser user) {
        Map<String, Object> value = new LinkedHashMap<String, Object>();
        value.put("id", user.getId());
        value.put("username", user.getUsername());
        value.put("email", user.getEmail());
        return value;
    }

    public static class LoginRequest {
        @NotBlank(message = "请输入用户名")
        private String username;
        @NotBlank(message = "请输入密码")
        private String password;

        public String getUsername() { return username; }
        public void setUsername(String username) { this.username = username; }
        public String getPassword() { return password; }
        public void setPassword(String password) { this.password = password; }
    }

    public static class RegisterRequest {
        @NotBlank(message = "请输入用户名")
        @Size(min = 3, max = 32, message = "用户名长度必须为 3～32 位")
        @Pattern(regexp = "^[\\p{L}\\p{N}_-]+$", message = "用户名只能包含中文、字母、数字、下划线或短横线")
        private String username;

        @NotBlank(message = "请输入邮箱")
        @Email(message = "邮箱格式不正确")
        @Size(max = 254, message = "邮箱不能超过 254 个字符")
        private String email;

        @NotBlank(message = "请输入密码")
        @Size(min = 8, max = 72, message = "密码长度必须为 8～72 位")
        private String password;

        @NotBlank(message = "请先获取图形验证码")
        @Size(max = 64, message = "验证码标识不正确")
        private String captchaId;

        @NotBlank(message = "请输入图形验证码")
        @Size(min = 4, max = 4, message = "图形验证码为 4 位")
        private String captchaCode;

        public String getUsername() { return username; }
        public void setUsername(String username) { this.username = username; }
        public String getEmail() { return email; }
        public void setEmail(String email) { this.email = email; }
        public String getPassword() { return password; }
        public void setPassword(String password) { this.password = password; }
        public String getCaptchaId() { return captchaId; }
        public void setCaptchaId(String captchaId) { this.captchaId = captchaId; }
        public String getCaptchaCode() { return captchaCode; }
        public void setCaptchaCode(String captchaCode) { this.captchaCode = captchaCode; }
    }
}
