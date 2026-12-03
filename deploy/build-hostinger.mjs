#!/usr/bin/env node
/**
 * Genera la carpeta lista para subir a Hostinger (hosting compartido):
 *
 *   build/public_html/           ← sube TODO su contenido a public_html
 *     index.html, trips/, trip/, _next/, .htaccess …   (sitio estático Next.js)
 *     api/                                              (backend PHP)
 *   build/buchintravel-hostinger.zip                    (lo mismo, comprimido)
 *
 * Uso:  node deploy/build-hostinger.mjs
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontend = path.join(root, "frontend");
const outDir = path.join(root, "build", "public_html");
const zipFile = path.join(root, "build", "buchintravel-hostinger.zip");

const step = (m) => console.log(`\n▶ ${m}`);

step("Dependencias PHP (SDK de Claude) en api/vendor");
const apiDir = path.join(root, "api");
if (fs.existsSync(path.join(apiDir, "vendor", "autoload.php"))) {
  console.log("   api/vendor ya existe");
} else {
  const has = (cmd) => {
    try {
      execSync(cmd, { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  };
  if (has("composer --version")) {
    execSync("composer install --no-dev --optimize-autoloader", { cwd: apiDir, stdio: "inherit" });
  } else if (has("docker --version")) {
    // Instala dentro del contenedor y copia empaquetado (mucho más rápido en Windows)
    const mount = apiDir.replace(/\\/g, "/");
    execSync(
      `docker run --rm -v "${mount}:/app" composer:2 sh -c "mkdir /build && cp /app/composer.json /app/composer.lock /build/ && cd /build && composer install --no-dev --no-progress --optimize-autoloader --ignore-platform-req=ext-* -q && tar czf /app/vendor.tgz vendor"`,
      { stdio: "inherit", env: { ...process.env, MSYS_NO_PATHCONV: "1" } }
    );
    execSync("tar xzf vendor.tgz", { cwd: apiDir, stdio: "inherit" });
    fs.rmSync(path.join(apiDir, "vendor.tgz"));
  } else {
    console.error("   ✖ Necesitas Composer o Docker para instalar el SDK de Claude (api/vendor).");
    process.exit(1);
  }
}
fs.copyFileSync(path.join(apiDir, "lib", ".htaccess"), path.join(apiDir, "vendor", ".htaccess"));

step("Compilando el frontend (next build → out/)");
// En producción la API vive en el mismo dominio: /api
execSync("npm run build", { cwd: frontend, stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_API_URL: "" } });

step("Preparando build/public_html");
fs.rmSync(path.join(root, "build"), { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(path.join(frontend, "out"), outDir, { recursive: true });

// API sin secretos locales ni archivos subidos en desarrollo
const skip = (src) => {
  const rel = path.relative(path.join(root, "api"), src).replace(/\\/g, "/");
  if (rel === "config.local.php") return false;
  if (rel.startsWith("storage/") && !["storage/.htaccess"].includes(rel)) return false;
  return true;
};
fs.cpSync(path.join(root, "api"), path.join(outDir, "api"), { recursive: true, filter: skip });
fs.mkdirSync(path.join(outDir, "api", "storage", "uploads"), { recursive: true });

step("Comprimiendo");
try {
  if (process.platform === "win32") {
    // tar.exe de Windows (bsdtar) crea .zip; el de Git Bash no
    const tar = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    execSync(`"${tar}" -a -c -f "${zipFile}" .`, { cwd: outDir, stdio: "inherit" });
  }
  else execSync(`cd "${outDir}" && zip -qr "${zipFile}" .`, { stdio: "inherit", shell: "/bin/sh" });
  console.log(`   ${path.relative(root, zipFile)}`);
} catch {
  console.log("   (no se pudo crear el .zip; sube la carpeta build/public_html directamente)");
}

console.log(`
✅ Listo.

Siguientes pasos en Hostinger (ver README → "Despliegue en Hostinger"):
  1. hPanel → Bases de datos MySQL → crea la base y el usuario.
  2. Administrador de archivos → public_html → sube y extrae el .zip.
  3. Copia api/config.example.php como api/config.local.php y pon tus datos.
  4. Abre https://tu-dominio.com/api/install.php una sola vez.
  5. Entra a https://tu-dominio.com y crea tu cuenta.
`);
