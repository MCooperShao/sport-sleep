package cn.cooper.rhythm.auth;

import cn.cooper.rhythm.common.ApiException;
import cn.cooper.rhythm.config.AppProperties;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Locale;

@Service
public class AuthService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private final AppUserRepository users;
    private final AuthSessionRepository sessions;
    private final PasswordEncoder passwordEncoder;
    private final AppProperties properties;
    private final CaptchaService captchaService;

    public AuthService(AppUserRepository users, AuthSessionRepository sessions, PasswordEncoder passwordEncoder, AppProperties properties, CaptchaService captchaService) {
        this.users = users;
        this.sessions = sessions;
        this.passwordEncoder = passwordEncoder;
        this.properties = properties;
        this.captchaService = captchaService;
    }

    @Transactional
    public LoginResult login(String username, String password) {
        AppUser user = users.findByUsername(username)
                .filter(candidate -> passwordEncoder.matches(password, candidate.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "用户名或密码不正确"));
        return createSession(user);
    }

    @Transactional
    public LoginResult register(String username, String email, String password, String captchaId, String captchaCode, String remoteAddress) {
        captchaService.checkRegistrationRate(remoteAddress);
        captchaService.verify(captchaId, captchaCode);
        String normalizedUsername = username == null ? "" : username.trim();
        String normalizedEmail = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        if (password == null || password.length() < 8 || password.length() > 72) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PASSWORD", "密码长度必须为 8～72 位");
        }
        if (users.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new ApiException(HttpStatus.CONFLICT, "USERNAME_EXISTS", "这个用户名已被注册");
        }
        if (users.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_EXISTS", "这个邮箱已被注册");
        }
        AppUser user = new AppUser(normalizedUsername, normalizedEmail, passwordEncoder.encode(password));
        try {
            users.saveAndFlush(user);
        } catch (DataIntegrityViolationException exception) {
            throw new ApiException(HttpStatus.CONFLICT, "ACCOUNT_EXISTS", "用户名或邮箱已被注册，请更换后重试");
        }
        return createSession(user);
    }

    private LoginResult createSession(AppUser user) {
        byte[] tokenBytes = new byte[32];
        RANDOM.nextBytes(tokenBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        Instant expiresAt = Instant.now().plus(properties.getAuth().getSessionTtlHours(), ChronoUnit.HOURS);
        sessions.save(new AuthSession(hashToken(token), user, expiresAt));
        return new LoginResult(token, expiresAt, user);
    }

    @Transactional(readOnly = true)
    public UserPrincipal resolve(String token) {
        if (token == null || token.length() < 32 || token.length() > 256) return null;
        return sessions.findByTokenHashAndExpiresAtAfter(hashToken(token), Instant.now())
                .map(session -> {
                    AppUser user = session.getUser();
                    return new UserPrincipal(user.getId(), user.getUsername());
                })
                .orElse(null);
    }

    @Transactional
    public void logout(String token) {
        if (token != null && !token.isEmpty()) sessions.deleteById(hashToken(token));
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            StringBuilder value = new StringBuilder(64);
            for (byte item : hash) value.append(String.format("%02x", item));
            return value.toString();
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    public static class LoginResult {
        private final String token;
        private final Instant expiresAt;
        private final AppUser user;

        LoginResult(String token, Instant expiresAt, AppUser user) {
            this.token = token;
            this.expiresAt = expiresAt;
            this.user = user;
        }

        public String getToken() { return token; }
        public Instant getExpiresAt() { return expiresAt; }
        public AppUser getUser() { return user; }
    }
}
