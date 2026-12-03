# Despliegue

El sitio se publica de forma independiente en `https://travel.brucecastillo.com`.
Un `push` a `main` ejecuta `.github/workflows/deploy.yml`, compila el frontend,
instala las dependencias PHP y sincroniza únicamente el document root del
subdominio.

La configuración sensible vive solamente en
`public_html/api/config.local.php` dentro del servidor. El workflow excluye ese
archivo y `api/storage`, por lo que los despliegues no sustituyen credenciales,
claves cifradas ni documentos subidos por los usuarios.

Configuración del environment `production` de GitHub:

- Secreto: `SSH_KEY`.
- Variables: `SITE_URL`, `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `PUBLIC_PATH`.

La base de datos y el subdominio se administran desde Hostinger y no comparten
archivos ni tablas con el portafolio principal.
