CREATE TABLE IF NOT EXISTS temperature_readings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    point_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    sampled_at DATETIME(3) NOT NULL COMMENT 'UTC at collection time',
    temperature_c DECIMAL(8, 2) NOT NULL,
    INDEX by_point_time (point_id, sampled_at)
);
