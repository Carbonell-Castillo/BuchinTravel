<?php
/**
 * Copia este archivo como config.local.php y rellena los datos de tu base de
 * datos de Hostinger (hPanel → Bases de datos → MySQL).
 * config.local.php nunca es accesible desde el navegador (.htaccess lo bloquea).
 */
return [
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'u123456789_buchin',
    'db_user' => 'u123456789_buchin',
    'db_pass' => 'TU_CONTRASEÑA',

    // Cadena larga y aleatoria. Cifra las API keys de Claude y firma descargas.
    // Si se deja vacía se genera sola en storage/.secret; si cambia o se pierde,
    // cada usuario tendrá que volver a vincular su API key.
    'app_secret' => '',

    // Modelo de Claude para el asistente
    'ai_model' => 'claude-sonnet-5-5',

    // Cámbialo a false cuando ya hayas creado tu cuenta: así solo podrá
    // registrarse quien reciba tu enlace de invitación.
    'allow_registration' => true,

    'max_trip_members' => 2,
];
