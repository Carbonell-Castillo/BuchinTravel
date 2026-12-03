#!/usr/bin/env node
/**
 * Compila y firma la app de Android (TWA) y la deja en frontend/public/app/BuchinTravel.apk,
 * de donde se publica con el sitio (Mi cuenta → "Descargar app Android").
 *
 * La app abre el sitio real (travel.brucecastillo.com) a pantalla completa: los cambios de la
 * web se ven en la app sin reinstalar. Solo hace falta recompilar si cambia algo nativo
 * (nombre, ícono, colores, permisos, dominio).
 *
 * Uso:
 *   npm run build:android            → compila con la versión actual
 *   npm run build:android -- --bump  → sube la versión (versionCode +1) antes de compilar
 *
 * Herramientas (JDK 17, Android SDK y llave de firma) en %USERPROFILE%\.buchintravel-android
 * o en la carpeta de la variable BT_ANDROID_HOME:
 *   jdk-17…/                     JDK 17
 *   sdk/                         Android SDK (build-tools 36, platform 36)
 *   keystore/buchintravel.keystore + keystore.properties  ← ¡respáldalos! sin ellos no se
 *                                                            pueden publicar actualizaciones
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const android = path.join(root, "android");
const home = process.env.BT_ANDROID_HOME || path.join(os.homedir(), ".buchintravel-android");
const fail = (m) => {
  console.error(`✖ ${m}`);
  process.exit(1);
};

const jdk = fs.existsSync(home) ? fs.readdirSync(home).find((d) => d.startsWith("jdk-17")) : null;
if (!jdk) fail(`No encontré el JDK 17 en ${home}`);
const javaHome = path.join(home, jdk);
const sdk = path.join(home, "sdk");
const buildTools = fs.existsSync(path.join(sdk, "build-tools")) ? fs.readdirSync(path.join(sdk, "build-tools")).sort().pop() : null;
if (!buildTools) fail(`No encontré el Android SDK (build-tools) en ${sdk}`);
const bt = path.join(sdk, "build-tools", buildTools);
const propsFile = path.join(home, "keystore", "keystore.properties");
if (!fs.existsSync(propsFile)) fail(`Falta la llave de firma: ${propsFile}`);
const props = Object.fromEntries(
  fs
    .readFileSync(propsFile, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);

// Versión
const gradleFile = path.join(android, "app", "build.gradle");
let gradle = fs.readFileSync(gradleFile, "utf8");
let code = Number(/versionCode (\d+)/.exec(gradle)?.[1] ?? 1);
if (process.argv.includes("--bump")) {
  code += 1;
  const name = `1.0.${code - 1}`;
  gradle = gradle
    .replace(/versionCode \d+/, `versionCode ${code}`)
    .replace(/versionName "[^"]*"/, `versionName "${name}"`)
    // La web sabe qué versión tiene instalada cada persona (para avisar de actualizaciones)
    .replace(/(launchUrl: '[^']*?app=)\d+/, `$1${code}`);
  fs.writeFileSync(gradleFile, gradle);
  const twa = path.join(android, "twa-manifest.json");
  if (fs.existsSync(twa)) {
    const j = JSON.parse(fs.readFileSync(twa, "utf8"));
    j.appVersionCode = code;
    j.appVersion = name;
    fs.writeFileSync(twa, JSON.stringify(j, null, 2) + "\n");
  }
  console.log(`▶ Versión ${name} (versionCode ${code})`);
}

fs.writeFileSync(path.join(android, "local.properties"), `sdk.dir=${sdk.replace(/\\/g, "/")}\n`);
const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, PATH: `${path.join(javaHome, "bin")}${path.delimiter}${process.env.PATH}` };
const win = process.platform === "win32";

console.log("▶ Compilando (Gradle)…");
execFileSync(path.join(android, win ? "gradlew.bat" : "gradlew"), ["assembleRelease", "--no-daemon", "-q", "--console=plain"], { cwd: android, env, stdio: "inherit", shell: win });

const outDir = path.join(android, "app", "build", "outputs", "apk", "release");
const unsigned = path.join(outDir, "app-release-unsigned.apk");
const aligned = path.join(outDir, "app-release-aligned.apk");
const target = path.join(root, "frontend", "public", "app", "BuchinTravel.apk");
fs.mkdirSync(path.dirname(target), { recursive: true });

console.log("▶ Alineando y firmando…");
execFileSync(path.join(bt, win ? "zipalign.exe" : "zipalign"), ["-f", "-p", "4", unsigned, aligned], { env, stdio: "inherit" });
execFileSync(
  path.join(bt, win ? "apksigner.bat" : "apksigner"),
  ["sign", "--v4-signing-enabled", "false", "--ks", props.storeFile, "--ks-key-alias", props.keyAlias, "--ks-pass", `pass:${props.storePassword}`, "--key-pass", `pass:${props.keyPassword}`, "--out", target, aligned],
  { env, stdio: "inherit", shell: win }
);
execFileSync(path.join(bt, win ? "apksigner.bat" : "apksigner"), ["verify", target], { env, stdio: "inherit", shell: win });

// Versión publicada: la app muestra "Hay una nueva versión" si la suya es menor
const versionName = /versionName "([^"]*)"/.exec(fs.readFileSync(gradleFile, "utf8"))?.[1] ?? String(code);
fs.writeFileSync(path.join(path.dirname(target), "version.json"), JSON.stringify({ versionCode: code, versionName, updated: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");

const mb = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
console.log(`\n✔ ${path.relative(root, target)} (${mb} MB, versionCode ${code})`);
console.log("  Se publica con el sitio en /app/BuchinTravel.apk al hacer push a main.");
