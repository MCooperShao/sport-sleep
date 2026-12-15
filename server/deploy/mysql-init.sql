-- 使用 root 在 MySQL Workbench 或 mysql 客户端执行。
-- 执行前，把两处 REPLACE_WITH_A_LONG_RANDOM_PASSWORD 改成同一个随机数据库密码。
-- 此账号只能访问 rhythm_health，不应使用 root 运行后端。

CREATE DATABASE IF NOT EXISTS rhythm_health
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'rhythm'@'127.0.0.1'
  IDENTIFIED BY 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
ALTER USER 'rhythm'@'127.0.0.1'
  IDENTIFIED BY 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT ALL PRIVILEGES ON rhythm_health.* TO 'rhythm'@'127.0.0.1';
FLUSH PRIVILEGES;
