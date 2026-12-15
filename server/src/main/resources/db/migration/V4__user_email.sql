ALTER TABLE app_user
    ADD COLUMN email VARCHAR(254) NULL AFTER username;

CREATE UNIQUE INDEX uk_app_user_email ON app_user (email);
