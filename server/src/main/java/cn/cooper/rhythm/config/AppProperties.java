package cn.cooper.rhythm.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public class AppProperties {
    private final Auth auth = new Auth();
    private final Sync sync = new Sync();

    public Auth getAuth() { return auth; }
    public Sync getSync() { return sync; }

    public static class Auth {
        private String username;
        private String password;
        private long sessionTtlHours = 720;

        public String getUsername() { return username; }
        public void setUsername(String username) { this.username = username; }
        public String getPassword() { return password; }
        public void setPassword(String password) { this.password = password; }
        public long getSessionTtlHours() { return sessionTtlHours; }
        public void setSessionTtlHours(long sessionTtlHours) { this.sessionTtlHours = sessionTtlHours; }
    }

    public static class Sync {
        private int pageSize = 500;
        private int maxBatchSize = 200;

        public int getPageSize() { return pageSize; }
        public void setPageSize(int pageSize) { this.pageSize = pageSize; }
        public int getMaxBatchSize() { return maxBatchSize; }
        public void setMaxBatchSize(int maxBatchSize) { this.maxBatchSize = maxBatchSize; }
    }
}
