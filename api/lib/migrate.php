<?php
/**
 * Migraciones automáticas de la base de datos.
 *
 * Al actualizar la app en Hostinger no hay que tocar phpMyAdmin: la primera
 * petición detecta la versión del esquema (guardada en storage/.schema-version)
 * y aplica los cambios pendientes. Cada paso es idempotente y un fallo no
 * tumba la API: se registra en el log y se reintenta en la siguiente petición.
 */
declare(strict_types=1);

const SCHEMA_VERSION = 12;

function schema_version_file(): string
{
    return rtrim((string) config('storage_path'), '/\\') . '/.schema-version';
}

function column_exists(PDO $pdo, string $table, string $column): bool
{
    // SHOW COLUMNS no admite parámetros preparados en MySQL: se usa information_schema
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $st->execute([$table, $column]);
    return (int) $st->fetchColumn() > 0;
}

function maybe_migrate(PDO $pdo): void
{
    $file = schema_version_file();
    $current = is_file($file) ? (int) trim((string) @file_get_contents($file)) : 0;
    if ($current >= SCHEMA_VERSION) {
        return;
    }
    // Base aún sin instalar: install.php se encarga
    if (!$pdo->query("SHOW TABLES LIKE 'users'")->fetch()) {
        return;
    }

    try {
        migrate_v2($pdo);
        migrate_v3($pdo);
        migrate_v4($pdo);
        migrate_v5($pdo);
        migrate_v6($pdo);
        migrate_v7($pdo);
        migrate_v8($pdo);
        migrate_v9($pdo);
        migrate_v10($pdo);
        migrate_v11($pdo);
        migrate_v12($pdo);
    } catch (Throwable $e) {
        error_log('[BuchinTravel] Migración fallida: ' . $e->getMessage());
        return;
    }

    try {
        ensure_dir(dirname($file));
        file_put_contents($file, (string) SCHEMA_VERSION, LOCK_EX);
    } catch (Throwable $e) {
        error_log('[BuchinTravel] No se pudo guardar la versión del esquema: ' . $e->getMessage());
    }
}

/** v2: claves de IA + checklist con secciones y la lista "antes de salir" */
function migrate_v2(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS user_ai_keys (
            user_id INT UNSIGNED PRIMARY KEY,
            key_enc TEXT NOT NULL,
            key_hint VARCHAR(16) NOT NULL,
            share_with_trips TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            CONSTRAINT fk_ai_keys_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    if (!column_exists($pdo, 'checklist_items', 'section')) {
        $pdo->exec('ALTER TABLE checklist_items ADD COLUMN section VARCHAR(40) NULL AFTER list');
    }
}

/** v3: foto de portada del viaje (Wikimedia) */
function migrate_v3(PDO $pdo): void
{
    if (!column_exists($pdo, 'trips', 'cover_photo')) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN cover_photo VARCHAR(600) NULL AFTER cover');
    }
}

/** v4: trenes, buses y ferris entre ciudades */
function migrate_v4(PDO $pdo): void
{
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS trains (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id INT UNSIGNED NOT NULL,
  mode VARCHAR(20) NOT NULL DEFAULT 'train',
  operator VARCHAR(80) NULL,
  number VARCHAR(40) NULL,
  from_station VARCHAR(120) NOT NULL,
  from_city VARCHAR(120) NULL,
  from_lat DECIMAL(10,7) NULL,
  from_lng DECIMAL(10,7) NULL,
  to_station VARCHAR(120) NOT NULL,
  to_city VARCHAR(120) NULL,
  to_lat DECIMAL(10,7) NULL,
  to_lng DECIMAL(10,7) NULL,
  depart_at DATETIME NOT NULL,
  arrive_at DATETIME NULL,
  platform VARCHAR(20) NULL,
  car VARCHAR(20) NULL,
  seats VARCHAR(60) NULL,
  seat_class VARCHAR(40) NULL,
  booking_ref VARCHAR(40) NULL,
  notes TEXT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_trains_trip (trip_id, depart_at),
  CONSTRAINT fk_trains_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
}

/** v5: boletos por persona (pases) en vuelos y trenes + guía de cómo llegar en actividades */
function migrate_v5(PDO $pdo): void
{
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS passes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id INT UNSIGNED NOT NULL,
  flight_id INT UNSIGNED NULL,
  train_id INT UNSIGNED NULL,
  member_id INT UNSIGNED NULL,
  name VARCHAR(80) NULL,
  seat VARCHAR(20) NULL,
  car VARCHAR(20) NULL,
  seat_class VARCHAR(40) NULL,
  ticket_number VARCHAR(40) NULL,
  booking_ref VARCHAR(40) NULL,
  notes TEXT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_passes_trip (trip_id),
  CONSTRAINT fk_passes_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  CONSTRAINT fk_passes_flight FOREIGN KEY (flight_id) REFERENCES flights(id) ON DELETE CASCADE,
  CONSTRAINT fk_passes_train FOREIGN KEY (train_id) REFERENCES trains(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
    if (!column_exists($pdo, 'activities', 'route')) {
        $pdo->exec('ALTER TABLE activities ADD COLUMN route TEXT NULL AFTER notes');
    }
}

/** v6: notificaciones push (dispositivos suscritos, avisos enviados y preferencias) */
function migrate_v6(PDO $pdo): void
{
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  endpoint TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  tz VARCHAR(64) NULL,
  user_agent VARCHAR(190) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint_hash),
  KEY idx_push_user (user_id),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS push_sent (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  kind_key VARCHAR(120) NOT NULL,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_sent (user_id, kind_key),
  KEY idx_push_sent_at (sent_at),
  CONSTRAINT fk_push_sent_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
    if (!column_exists($pdo, 'users', 'notify_prefs')) {
        $pdo->exec('ALTER TABLE users ADD COLUMN notify_prefs TEXT NULL AFTER color');
    }
}

/** v7: presupuesto del viaje (en la moneda principal) */
function migrate_v7(PDO $pdo): void
{
    if (!column_exists($pdo, 'trips', 'budget')) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN budget DECIMAL(12,2) NULL AFTER currency');
    }
}

/** v8: recuperar contraseña (enlaces de un solo uso que vencen en 60 min) */
function migrate_v8(PDO $pdo): void
{
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS password_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  ip VARCHAR(45) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reset_token (token_hash),
  KEY idx_reset_user (user_id, created_at),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
}

/** v9: pendientes por día (checklist) y documentos importantes por persona */
function migrate_v9(PDO $pdo): void
{
    if (!column_exists($pdo, 'checklist_items', 'day')) {
        $pdo->exec('ALTER TABLE checklist_items ADD COLUMN day DATE NULL AFTER section, ADD KEY idx_checklist_day (trip_id, day)');
    }
    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS travel_docs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id INT UNSIGNED NOT NULL,
  member_id INT UNSIGNED NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'other',
  title VARCHAR(120) NULL,
  number VARCHAR(80) NULL,
  issuer VARCHAR(120) NULL,
  valid_from DATE NULL,
  expires_on DATE NULL,
  phone VARCHAR(40) NULL,
  notes TEXT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_travel_docs_trip (trip_id, member_id),
  CONSTRAINT fk_travel_docs_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
SQL);
}

/** v10: dividir un gasto entre ciertas personas o con montos por persona */
function migrate_v10(PDO $pdo): void
{
    if (!column_exists($pdo, 'expenses', 'split')) {
        $pdo->exec('ALTER TABLE expenses ADD COLUMN split TEXT NULL AFTER shared');
    }
}

/** v11: presupuesto por día (en la moneda principal) */
function migrate_v11(PDO $pdo): void
{
    if (!column_exists($pdo, 'trips', 'daily_budget')) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN daily_budget DECIMAL(12,2) NULL AFTER budget');
    }
}

/** v12: presupuesto por persona (JSON con total y por día de cada integrante) */
function migrate_v12(PDO $pdo): void
{
    if (!column_exists($pdo, 'trips', 'member_budgets')) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN member_budgets TEXT NULL AFTER daily_budget');
    }
}
