# 节律健康日志：本机运行与私有部署

## 组成

- `app/`：React 前端，负责图表、手动编辑和本地 OCR。原始截图默认不上传。
- `server/`：Java 8 / Spring Boot API，负责登录、会话和增量同步。
- MySQL：持久保存记录、删除标记、同步版本和会话。
- Nginx：生产环境提供 HTTPS，并把同源 `/api` 请求转发到 `127.0.0.1:8080`。

## 一、当前电脑首次运行

### 1. 创建数据库专用账号

用 root 打开 `deploy/mysql-init.sql`，把两处 `REPLACE_WITH_A_LONG_RANDOM_PASSWORD` 替换为同一个随机密码，然后在 MySQL Workbench 或 mysql 客户端执行。不要把真实密码写入此 SQL 文件或发到聊天中。

### 2. 填写私有配置

复制 `local-config.example.properties` 为 `local-config.properties`，填写：

- `spring.datasource.password`：上一步的数据库密码。
- `app.auth.password`：网页登录密码，建议与数据库密码不同。

`local-config.properties` 已被 `.gitignore` 排除。后端只使用 `rhythm` 专用账号，不需要 root。

### 3. 构建并启动后端

在 Windows PowerShell 的 `server` 目录执行：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk1.8.0_131'
.\mvnw.cmd clean package
& "$env:JAVA_HOME\bin\java.exe" -jar "target\rhythm-server.jar"
```

首次启动时 Flyway 自动建表。健康检查地址为 `http://127.0.0.1:8080/api/health`。

### 4. 启动前端并迁移旧数据

在 `app` 目录执行：

```powershell
npm run dev
```

打开前端，使用 `app.auth.username` 和 `app.auth.password` 登录。当前浏览器若存在旧版 `rhythm-health-data-v1`，系统会先检查服务器：只有服务器为空才自动迁移；若已有云端数据，则以服务器为准，旧数据不会覆盖它。

迁移后先在“数据管理”导出一次完整备份。若部署到另一台服务器或新域名，首次登录服务器网站后，通过“数据管理 → 导入备份”恢复这份文件。

## 二、部署到自己的 Linux 服务器

### 1. 构建发布文件

```bash
cd app
npm ci
npm run build

cd ../server
./mvnw clean package
```

需要上传：

- `app/dist/` 内全部文件 → `/opt/rhythm/web/`
- `server/target/rhythm-server.jar` → `/opt/rhythm/server/rhythm-server.jar`
- 私有 `local-config.properties` → `/opt/rhythm/server/local-config.properties`

私有配置不要放进 `dist`、Nginx 网站目录或 Git。建议权限：

```bash
sudo chown -R rhythm:rhythm /opt/rhythm
sudo chmod 600 /opt/rhythm/server/local-config.properties
```

### 2. 配置数据库与 Java 服务

在服务器 MySQL 中同样执行替换密码后的 `deploy/mysql-init.sql`。数据库和后端应在同一台机器，JDBC 使用 `127.0.0.1`。

参考 `deploy/rhythm-server.service.example` 创建 `/etc/systemd/system/rhythm-server.service`，然后：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now rhythm-server
sudo systemctl status rhythm-server
curl http://127.0.0.1:8080/api/health
```

### 3. 配置 Nginx 与 HTTPS

参考 `deploy/nginx-rhythm.conf.example`：

- 把 `rhythm.example.com` 全部替换为实际域名。
- 配置该域名的 HTTPS 证书。
- 前端根目录保持 `/opt/rhythm/web`。
- `/api/` 只转发到 `127.0.0.1:8080`，不要另开宽松跨域。

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

公网只开放 80／443；MySQL 3306 和 Java 8080 不对公网开放。手机与电脑都访问同一个 HTTPS 域名。

## 三、同步口径与维护

- 页面每 20 秒拉取一次更新；保存、点击“立即同步”和恢复联网时也会同步。
- 修改先写当前设备缓存，再进入待上传队列。拉取时不会用服务器旧值覆盖尚未确认的本地修改。
- 同一记录被多个设备修改时，最后到达服务器的修改生效；当前不是字段级冲突合并。
- 删除通过删除标记同步，其他设备拉取后也会删除。
- OCR 继续在当前设备执行，服务器只接收确认后的结构化记录。

建议每天备份 MySQL：

```bash
mysqldump --single-transaction --routines --triggers rhythm_health > rhythm_health.sql
```

同时保留定期从网页导出的 JSON 完整备份。升级时先备份数据库，再替换 JAR 和前端 `dist` 内容；数据库结构升级由 Flyway 执行。
