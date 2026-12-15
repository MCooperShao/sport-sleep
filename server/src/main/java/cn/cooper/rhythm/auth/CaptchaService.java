package cn.cooper.rhythm.auth;

import cn.cooper.rhythm.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class CaptchaService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int MAX_CAPTCHAS = 5000;
    private final Map<String, CaptchaEntry> entries = new ConcurrentHashMap<String, CaptchaEntry>();
    private final Map<String, List<Instant>> attempts = new HashMap<String, List<Instant>>();

    public Captcha issue(String remoteAddress) {
        checkRate("captcha:" + remoteAddress, 60, 5);
        cleanupExpired();
        if (entries.size() >= MAX_CAPTCHAS) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "CAPTCHA_BUSY", "验证码请求过多，请稍后再试");
        }
        String id = randomToken(24);
        String code = randomCode();
        Instant expiresAt = Instant.now().plus(5, ChronoUnit.MINUTES);
        entries.put(id, new CaptchaEntry(hash(code), expiresAt));
        return new Captcha(id, code, render(code), expiresAt);
    }

    public void verify(String id, String code) {
        CaptchaEntry entry = id == null ? null : entries.remove(id.trim());
        if (entry == null || !entry.expiresAt.isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CAPTCHA", "验证码已失效，请刷新后重试");
        }
        String normalized = code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
        if (!MessageDigest.isEqual(entry.codeHash, hash(normalized))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CAPTCHA", "图形验证码不正确，请重新输入");
        }
    }

    public void checkRegistrationRate(String remoteAddress) {
        checkRate("register:" + remoteAddress, 10, 15);
    }

    private synchronized void checkRate(String key, int maximum, long windowMinutes) {
        Instant now = Instant.now();
        Instant cutoff = now.minus(windowMinutes, ChronoUnit.MINUTES);
        List<Instant> recent = attempts.get(key);
        if (recent == null) {
            recent = new ArrayList<Instant>();
            attempts.put(key, recent);
        }
        recent.removeIf(time -> !time.isAfter(cutoff));
        if (recent.size() >= maximum) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "操作过于频繁，请稍后再试");
        }
        recent.add(now);
        if (attempts.size() > 10000) {
            Iterator<Map.Entry<String, List<Instant>>> iterator = attempts.entrySet().iterator();
            while (iterator.hasNext()) {
                Map.Entry<String, List<Instant>> item = iterator.next();
                item.getValue().removeIf(time -> !time.isAfter(cutoff));
                if (item.getValue().isEmpty()) iterator.remove();
            }
        }
    }

    private void cleanupExpired() {
        Instant now = Instant.now();
        entries.entrySet().removeIf(item -> !item.getValue().expiresAt.isAfter(now));
    }

    private String randomCode() {
        StringBuilder value = new StringBuilder(4);
        for (int index = 0; index < 4; index++) value.append(CHARACTERS.charAt(RANDOM.nextInt(CHARACTERS.length())));
        return value.toString();
    }

    private String randomToken(int bytes) {
        byte[] value = new byte[bytes];
        RANDOM.nextBytes(value);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    private byte[] hash(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private String render(String code) {
        int width = 168;
        int height = 58;
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            graphics.setColor(new Color(247, 249, 252));
            graphics.fillRect(0, 0, width, height);
            for (int index = 0; index < 7; index++) {
                graphics.setColor(randomColor(130, 205));
                graphics.setStroke(new BasicStroke(1.2f));
                graphics.drawLine(RANDOM.nextInt(width), RANDOM.nextInt(height), RANDOM.nextInt(width), RANDOM.nextInt(height));
            }
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 31));
            for (int index = 0; index < code.length(); index++) {
                AffineTransform original = graphics.getTransform();
                int x = 22 + index * 35;
                int y = 39 + RANDOM.nextInt(7) - 3;
                graphics.rotate((RANDOM.nextDouble() - 0.5) * 0.45, x, y - 10);
                graphics.setColor(randomColor(35, 115));
                graphics.drawString(String.valueOf(code.charAt(index)), x, y);
                graphics.setTransform(original);
            }
            for (int index = 0; index < 45; index++) {
                graphics.setColor(randomColor(90, 190));
                graphics.fillRect(RANDOM.nextInt(width), RANDOM.nextInt(height), 1, 1);
            }
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            ImageIO.write(image, "png", output);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(output.toByteArray());
        } catch (IOException exception) {
            throw new IllegalStateException("验证码图片生成失败", exception);
        } finally {
            graphics.dispose();
        }
    }

    private Color randomColor(int minimum, int maximum) {
        int range = maximum - minimum + 1;
        return new Color(minimum + RANDOM.nextInt(range), minimum + RANDOM.nextInt(range), minimum + RANDOM.nextInt(range));
    }

    private static class CaptchaEntry {
        private final byte[] codeHash;
        private final Instant expiresAt;

        private CaptchaEntry(byte[] codeHash, Instant expiresAt) {
            this.codeHash = codeHash;
            this.expiresAt = expiresAt;
        }
    }

    public static class Captcha {
        private final String id;
        private final String code;
        private final String image;
        private final Instant expiresAt;

        Captcha(String id, String code, String image, Instant expiresAt) {
            this.id = id;
            this.code = code;
            this.image = image;
            this.expiresAt = expiresAt;
        }

        public String getId() { return id; }
        public String getCode() { return code; }
        public String getImage() { return image; }
        public Instant getExpiresAt() { return expiresAt; }
    }
}
