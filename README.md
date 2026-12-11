# BuchinTravel ✈️

Organizador de viajes para dos personas: vuelos y boletos, itinerario día por día, hospedaje, lugares para comer y visitar en un mapa, países y ciudades, notas, pendientes, gastos compartidos e historial de cambios.

- **Frontend:** Next.js 16 exportado como **sitio 100 % estático** (`output: "export"`), Tailwind CSS 4, [Motion](https://motion.dev) para animaciones, Leaflet + OpenStreetMap para los mapas (sin API key).
- **Backend:** PHP 8.2+ sin frameworks, MySQL/MariaDB. Funciona en hosting compartido (Hostinger). Usa Composer solo para el SDK oficial de Claude (`anthropic-ai/sdk`).
- **IA:** asistente con **Claude Sonnet** (`claude-sonnet-5-5`) mediante la API key de cada usuario, guardada cifrada en el servidor.
- **Docker:** una sola imagen (Apache + PHP + el sitio compilado) + MySQL, que replica el entorno de Hostinger.

---

## Funciones

| Sección | Qué hace |
|---|---|
| **Hoy** | Cuenta regresiva antes del viaje; durante el viaje, "Día N de M" con anillo de progreso que avanza cada día, país/ciudad actual, próximo vuelo con cuenta regresiva, dónde duermes esta noche, plan del día con check, notas fijadas, pendientes y actividad reciente. |
| **Itinerario** | Días del viaje con su país. Línea de tiempo por día que mezcla vuelos, check-in/out y actividades; mapa con la ruta numerada del día; ideas a partir de lugares guardados; vista "Todo". **Agregado rápido** ("13:00 ramen en Ichiran" + Enter: detecta hora, categoría y lugar guardado) y un composer visual con vista previa, días en tarjetas, horarios rápidos, duración y aviso de choques de horario. Cada actividad tiene su **entrada** (PDF, foto o pase de Wallet) con botón "Abrir entrada" para mostrarla en la puerta, y un **detalle** con mapa, Google Maps / Apple Maps / Waze, datos del lugar, notas y consejos de Claude. **Mi día con Claude**: botón flotante que abre un chat enfocado en el día que estás viendo (con su propia conversación); Claude puede proponer actividades, mover horarios o días y quitar cosas, y cada cambio se aprueba con "Aplicar" o "Quitar". **Baños cerca** y **Guardar maleta**: buscan baños públicos, lockers y consignas cerca de tu ubicación, tu hospedaje o las actividades del día (OpenStreetMap vía Nominatim, gratis), con distancia a pie, si es de pago o accesible, "Ir" en Google Maps y opción de guardarlos como lugares; también aparecen en *Hoy* durante el viaje. Los que conoces se guardan con **"Estoy aquí"** (tu ubicación actual) o pegando el enlace de Google Maps / tocando el mapa, con detalles rápidos (gratis, accesible, lockers, consigna…); también puedes mandarle la ubicación al chat ("guarda este baño: <enlace>") y queda ubicada en el mapa. |
| **Estoy aquí** | Detección de ubicación opcional (por dispositivo). Al llegar a un lugar guardado o a un plan de hoy aparece "¿Están aquí?" para marcarlo como visitado o hecho, con un toque; en modo automático se marca solo si se quedan unos minutos, con opción de deshacer. En Hoy, "Cerca de ti" muestra los lugares pendientes por distancia y tiempo caminando; el mapa muestra tu punto azul. La ubicación nunca sale del navegador. Requiere HTTPS. |
| **Asistente IA** | Chat con Claude que conoce todo el viaje (vuelos, hoteles, itinerario, lugares, notas). Sus recomendaciones se guardan con un toque como lugar, actividad, pendiente o nota. |
| **Mapa** | Lugares, hospedajes y actividades; filtros por capa, destino y día (con ruta). Botón "Cómo llegar" que abre Google Maps. Los mapas tienen botón **Centrar** (vuelve a encuadrar todo) y, en el itinerario, **Mi ubicación**. Nuevas categorías de lugar: *Guardar maleta* y *Baño*. **Estaciones de tren** en el mapa del día y en la pestaña Mapa: salida y llegada con hora, andén y el coche/asiento de cada persona, "Cómo llegar desde el hotel", "Desde donde estoy" y "De la estación al hotel" (transporte público en Google Maps). Si un tren no tiene coordenadas (p. ej. leído de un boleto), la estación se ubica sola con OpenStreetMap y se guarda en el tren. |
| **Países y ruta** | Destinos por país y ciudad con fechas, días por país y una línea de ruta. |
| **Vuelos** | Tarjetas tipo pase de abordar: terminal, puerta, asientos, PNR copiable, equipaje y boletos adjuntos. |
| **Hospedaje** | Check-in/out, noches, dirección en el mapa, confirmación, teléfono y reserva. |
| **Lugares y comida** | Restaurantes, cafés, bares, atracciones…, con imperdibles, visitados, calificación, precio, filtro por país y "+ Itinerario". |
| **Boletos y docs** | Sube PDF, fotos o pases `.pkpass` (arrastrar y soltar), los vinculas a un vuelo, hotel o lugar y los abres con enlaces firmados temporales. Con **"Leer con IA"**, Claude lee el boleto o la reserva y prellena el vuelo, hotel o entrada (también desde Vuelos → "Desde boleto" y Hospedaje → "Desde reserva"). Acepta hasta 8 archivos a la vez y capturas pegadas desde el portapapeles (Ctrl+V o botón "Pegar"); cada registro queda vinculado al archivo de donde salió. |
| **Checklist** | Tres listas: **Antes de salir** (casa, celular, documentos a la mano), **Equipaje** y **Pendientes**, con secciones, responsable por persona y progreso. Plantillas hechas para tu viaje (adaptador de corriente por país, ropa según los días, abrigo según la temporada, efectivo en la moneda local), sugerencias de Claude, "Desmarcar todo" para el regreso y un **Modo salida** a pantalla completa que celebra cuando todo está listo. |
| **Notas** | Notas de colores fijables (las importantes aparecen en Hoy). |
| **Gastos** | Multimoneda con total aproximado en la moneda del viaje (tipos de cambio de open.er-api.com), gasto por día y por persona, gráfica diaria, desglose por categoría con filtro, búsqueda y quién le debe a quién. Cada gasto se divide entre quienes elijas, a partes iguales o por montos (con aviso de cuánto falta o sobra), y *Cuentas claras* calcula las transferencias mínimas para quedar a mano. |
| **Enlaces de hospedaje** | Pega el enlace de Airbnb, Booking, Expedia, Agoda, Vrbo… y se llenan el nombre y las fechas cuando el enlace los trae. Un enlace de Google Maps o Apple Maps (también los cortos `maps.app.goo.gl`) llena la ubicación; `api/maps.php` resuelve los cortos solo hacia dominios de mapas. |
| **Trenes y traslados** | Trenes, trenes bala, buses y ferris con estaciones, andén, coche, asiento, clase y reservación; el buscador sugiere estaciones reales (OpenStreetMap) y las ubica en el mapa. Aparecen en el itinerario y en Hoy, con la ruta a la estación (y a qué hora llegar), de la estación al hotel y "Ruta y horarios" en Google Maps. Sugiere los trayectos que faltan entre ciudades y Claude también los lee desde el boleto. |
| **Boletos por persona** | Cada vuelo y tren tiene su lista de pasajeros: los integrantes del viaje aparecen solos y se pueden agregar otros. Cada persona guarda su coche, asiento, clase, número de boleto y su propio pase o boleto (PDF, foto o Wallet). Al leer pases con Claude, cada pasajero queda con su asiento y su archivo; si el vuelo o tren ya existe, solo se agregan los boletos. |
| **Documentos importantes** | Pestaña *Documentos*: pasaporte, visa, identificación, seguro de viaje, licencia y vacunas de cada persona (o "de todos"): número oculto con botón para ver y copiar, vigencia, teléfono de asistencia (*Llamar a asistencia*) y copia en foto o PDF. Avisa si algo está vencido, vence antes de terminar el viaje o el pasaporte tiene menos de 6 meses de vigencia, y sugiere agregar lo que falta (pasaporte de cada quien, seguro). *Llenar con IA* lee fotos o PDF de pasaportes, visas y pólizas y deja cada documento listo para revisar; también se puede pedir en el asistente ("mi pasaporte es G123 y vence en 2031"). Si esa persona ya tenía ese documento sin número, se completa en lugar de duplicarse. |
| **Pendientes por día** | Cada día del itinerario tiene su lista numerada ("lo primero: comprar la tarjeta de transporte"), también en *Hoy* (con los atrasados). Sugiere tareas según el día: llegada a una ciudad (tarjeta de transporte, efectivo, eSIM), check-in en línea la víspera de un vuelo, maletas el día del check-out. En *Checklist → Pendientes* se agrupan por día y cada uno se puede mover de día; el asistente y el resumen de las 8:00 también los usan. |
| **Cómo llegar (actividades)** | Cada actividad puede tener una guía paso a paso: a pie → metro → tren → bus…, con línea, estaciones, minutos y notas. Cada tramo puede llevar su ubicación (buscador de estaciones/paradas o enlace de Google Maps) y se dibuja en un mapa. Se exporta a Google Maps (ruta completa en transporte público o con todas las paradas), cada tramo se abre por separado y la guía se comparte como texto. Se arma a mano o Claude la propone desde el hotel de ese día. |
| **Asistente con archivos** | En el chat se adjuntan, arrastran o pegan (Ctrl+V) entradas, boletos y capturas, junto con una instrucción ("agrégalo el sábado a las 10"). Claude propone la actividad en su día con el archivo vinculado (y cómo llegar), guarda el boleto de una persona en el vuelo/tren que ya existe y detecta vuelos, trenes y hospedajes nuevos. Se guarda con un toque o con "Guardar todo". |
| **Gastos desde boletos y recibos** | Claude lee el total pagado (precio, *total*, 合計…), la moneda y la fecha de compra de boletos, reservas, entradas y recibos. En *Leer con IA* cada uno trae *Agregar a gastos* con el formulario ya lleno (concepto, monto, moneda, categoría y fecha); un recibo suelto (restaurante, tienda, taxi) aparece como gasto. En el asistente, adjuntar un recibo propone el gasto con su equivalente en tu moneda. Avisa si ya existe un gasto con el mismo monto para no duplicarlo. |
| **Itinerario → boleto** | Cada noche, también la del check-in (por si sales y regresas el mismo día), el día cierra con *Esta noche · hospedaje* y cómo volver. Tocar un vuelo, una llegada, un check-in o "Esta noche duermes en…" abre el boleto u hospedaje con rutas: al aeropuerto (y a qué hora llegar), del aeropuerto al hotel, Uber y transporte público. |
| **Historial** | Registro de todo lo que cada persona agregó, cambió o borró. |
| **Ajustes y personas** | Editar el viaje, enlace de invitación (WhatsApp / compartir), permisos *editor* o *solo ver*, salir o eliminar el viaje. |

Cada viaje usa como portada una **atracción turística de su destino**: Monte Fuji, Alhambra, Coliseo, Machu Picchu, Chichén Itzá… Hay una selección revisada para unos 50 países y 55 ciudades (`frontend/src/lib/landmarks.ts`), que carga al instante y sin consultas externas. Si el viaje es a una sola ciudad, se usa su atracción; si recorre varias, el gran ícono del país. Al editar el viaje puedes elegir otra atracción o una foto de tus lugares turísticos guardados, buscar cualquier lugar o dejar solo un color. Las fotos son de Wikimedia Commons, con licencia libre; para destinos fuera de la selección se busca la foto en Wikipedia. Toda la interfaz usa íconos [Lucide](https://lucide.dev) en lugar de emojis, para que se vea igual en Windows, Android e iOS.

Los cambios de tu acompañante se sincronizan solos (al volver a la pestaña y cada 45 s) y aparece un aviso.

---

## Desarrollo local

Requisitos: Docker Desktop y Node 20+.

```bash
# 1) API PHP + MySQL (+ el sitio compilado) en http://localhost:8080
docker compose up -d --build

# 2) Frontend con recarga en caliente en http://localhost:3000
cd frontend
npm install
npm run dev          # usa NEXT_PUBLIC_API_URL de .env.development
```

- phpMyAdmin (opcional): `docker compose --profile tools up -d` → http://localhost:8081
- Para borrar todos los datos locales: `docker compose down -v`
- Variables configurables en `.env` (copia `.env.example`).

## Despliegue en Hostinger (hosting compartido)

1. **Genera el paquete** en tu computadora:
   ```bash
   npm run build:hostinger      # o: node deploy/build-hostinger.mjs
   ```
   Se crea `build/public_html/` y `build/buchintravel-hostinger.zip`.
2. **Base de datos:** en hPanel → *Bases de datos → MySQL*, crea una base, un usuario y su contraseña.
3. **Sube los archivos:** en hPanel → *Administrador de archivos → public_html*, sube el `.zip` y extráelo ahí. Debe quedar `public_html/index.html`, `public_html/.htaccess` y `public_html/api/…`.
4. **Configura:** copia `api/config.example.php` como `api/config.local.php` y escribe los datos de la base de datos.
5. **Instala las tablas:** abre `https://tu-dominio.com/api/install.php` una sola vez. También puedes importar `api/schema.sql` desde phpMyAdmin.
   Al **actualizar** la app más adelante basta con subir los archivos nuevos: la API aplica sola los cambios de la base de datos en la primera petición (versión guardada en `api/storage/.schema-version`).
6. **Comprueba:** `https://tu-dominio.com/api/health.php` debe responder `"installed": true`.
7. Entra a `https://tu-dominio.com`, crea tu cuenta y tu viaje. Luego, en *Ajustes y personas*, genera el enlace para tu acompañante.
8. **Recomendado:** cuando ya estén registrados los dos, pon `'allow_registration' => false` en `config.local.php`. Así solo se puede crear una cuenta con un enlace de invitación.

Activa SSL en hPanel → *Seguridad → SSL* y "Forzar HTTPS", o descomenta las líneas correspondientes en `.htaccess`.

**PHP:** en hPanel → *Avanzado → Configuración de PHP*, elige **PHP 8.2 o superior** y verifica que estén activas las extensiones `pdo_mysql`, `curl`, `openssl` y `fileinfo` (vienen activas por defecto).

**Clave secreta (importante para la IA):** pon una cadena larga y aleatoria en `'app_secret'` de `config.local.php`. Con ella se cifran las API keys de Claude y se firman los enlaces de descarga. Si la cambias o la pierdes, cada usuario tendrá que volver a vincular su API key.

## App en el teléfono y notificaciones

**App de Android (TWA).** `android/` es una *Trusted Web Activity*: abre `https://travel.brucecastillo.com` a pantalla completa, sin barra de direcciones, con su ícono, splash y notificaciones de Android. Como carga el sitio real, **cada cambio publicado en la web aparece en la app al instante**, sin reinstalar.

- Descarga: *Mi cuenta → App en tu teléfono → Descargar app Android* (`/app/BuchinTravel.apk`). Android pedirá permitir instalar apps de esa fuente.
- Paquete `com.brucecastillo.buchintravel`. El vínculo app ↔ sitio está en `frontend/public/.well-known/assetlinks.json` (huella SHA-256 de la llave); el deploy lo sube aparte porque `.well-known` es del servidor.
- Recompilar (solo si cambia algo nativo: nombre, ícono, colores, permisos, dominio): `npm run build:android` (o `-- --bump` para subir la versión). Usa el JDK 17, el Android SDK y la llave de `%USERPROFILE%\.buchintravel-android`.
- **Respaldar** `%USERPROFILE%\.buchintravel-android\keystore\` (la llave y su contraseña): sin ella no se puede publicar una actualización que se instale encima de la actual.
- **Enlaces que abren la app** (Android App Links): cualquier enlace de `travel.brucecastillo.com` —p. ej. la invitación al viaje— se abre directo en la app si está instalada (Android lo verifica al instalar/actualizar; se ve en *Ajustes → Apps → BuchinTravel → Abrir de forma predeterminada*). En el navegador de Android aparece *Abrir en la app* o *Instalar*.
- **Compartir → BuchinTravel**: desde Galería, Gmail o WhatsApp se comparten boletos, capturas o PDFs; la app pregunta a qué viaje van y los pasa al asistente o a *Leer boletos con Claude*.
- **Atajos del ícono** (mantener presionado): Hoy, Boletos, Asistente y Registrar gasto, directo al viaje en curso.
- **Actualizaciones**: `npm run build:android -- --bump` publica el APK y `/app/version.json`; la app muestra *Nueva versión* cuando la instalada es más vieja.
- En iPhone / computadora: es una PWA instalable (Safari → Compartir → *Agregar a inicio*; en Chrome/Edge, *Instalar app*).

**Notificaciones push (Web Push, sin Firebase).** Cada persona las activa en *Mi cuenta → Notificaciones* (o con la tarjeta en *Hoy*) y elige qué avisos quiere:

| Aviso | Cuándo |
|---|---|
| Vuelos | 24 h antes (check-in en línea) y 3 h antes, con terminal, puerta y su asiento |
| Trenes, buses y ferris | 1 h antes, con andén, coche y asiento de su boleto |
| Planes | Cuando toca salir (según *Cómo llegar*: trayecto + 10 min) o 30 min antes |
| Hospedaje | El día del check-in (9:00) y del check-out (8:00) |
| Resumen | Cada día del viaje a las 8:00, y la víspera a las 20:00 con los pendientes |
| Cambios | Cuando el acompañante agrega o cambia algo (máx. uno cada 10 min) |

Las horas usan la zona horaria del teléfono (se actualiza al abrir la app), así siguen al viajero. Las llaves VAPID se crean solas en `api/storage/.vapid.json`. Los recordatorios se revisan cada ~5 min "de paso" con el uso de la app; para que lleguen aunque nadie la abra, programa en hPanel → *Avanzado → Cron Jobs* cada 5 minutos:

```
php /home/USUARIO/domains/travel.brucecastillo.com/public_html/api/cron.php
```

**Costos:** nada de esto requiere servicios de pago. Las notificaciones usan Web Push (servicio gratuito de Google/Chrome, sin Firebase), los recordatorios corren con el uso normal de la app (el Cron Job es opcional e incluido en el hosting) y el APK se publica en el mismo sitio, sin tienda de apps.

**Sin conexión.** El service worker guarda la app y los últimos datos del viaje: itinerario, vuelos y boletos se pueden consultar sin internet; al reconectar se actualiza solo.

## Correo (recuperar contraseña)

En *Iniciar sesión → ¿Olvidaste tu contraseña?* se pide un enlace por correo (vence en 60 min, un solo uso, máx. 3 por hora por cuenta). Al elegir la nueva contraseña se cierran todas las sesiones, se entra directo y llega un aviso de "tu contraseña cambió". La respuesta es la misma exista o no la cuenta.

**Sin costo extra.** Por defecto se envía con `mail()` de PHP, incluido en el hosting. Para que llegue mejor a la bandeja de entrada se puede usar SMTP con **una de estas opciones gratuitas** (no hace falta contratar nada):

- **Buzón de Hostinger** — solo si hPanel → *Correos* lo muestra como incluido en tu plan (si pide pago, no lo crees).
- **Gmail** — tu cuenta de Gmail con una *contraseña de aplicación* (Cuenta de Google → Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones). Gratis, hasta ~500 correos al día: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=tu@gmail.com`.

**Configurar el envío (una vez):**

1. Elige el buzón: el de Hostinger (si viene en tu plan), p. ej. `no-reply@brucecastillo.com`, o tu Gmail.
2. En GitHub (environment `production`) guarda los datos; el deploy los escribe en el servidor (`api/config.mail.php`, fuera del repo y bloqueado por `.htaccess`):
   ```bash
   gh variable set SMTP_USER --env production --body "no-reply@brucecastillo.com"
   gh secret set SMTP_PASS --env production        # te pide la contraseña del buzón
   gh workflow run "Deploy travel"                 # o cualquier push a main
   ```
   Opcionales: `SMTP_HOST` (por defecto `smtp.hostinger.com`; con Gmail: `gh variable set SMTP_HOST --env production --body smtp.gmail.com`), `SMTP_PORT` (465) y `MAIL_FROM`.
3. Comprueba en `https://travel.brucecastillo.com/api/health.php` que diga `"mail":"smtp"`.

Sin SMTP se intenta `mail()` de PHP con remitente `no-reply@` del dominio (`"mail":"mail"`); llega menos a la bandeja de entrada. Fuera de GitHub también se puede poner `smtp_*` en `config.local.php` (ver `config.example.php`). En Docker los correos llegan a **Mailpit**: http://localhost:8025.

## Asistente con Claude

1. Crea una API key en [console.anthropic.com](https://console.anthropic.com/settings/keys) y agrega saldo a tu cuenta de Anthropic.
2. En la app: menú de tu avatar → **Mi cuenta → Asistente con Claude**, pega la key y pulsa **Probar y guardar**. La app la valida contra Anthropic antes de guardarla.
3. Con **"Compartir con mis viajes"** activado, tu acompañante también puede usar el asistente con tu key.

Qué hace la IA (modelo `claude-sonnet-5-5`, configurable con `AI_MODEL` o `'ai_model'`):

| Función | Dónde | Detalle |
|---|---|---|
| Chat del viaje | Pestaña **Asistente IA** | Recibe el contexto del viaje en caché y responde con propuestas que se guardan con un toque. |
| Leer boletos y reservas | Boletos, Vuelos, Hospedaje | Lee el PDF o la foto y extrae vuelos, hoteles y entradas con salida estructurada. |
| Información de un lugar | Detalle de una actividad | Usa búsqueda web para dar horario, precio, reservas, cómo llegar y consejos, con fuentes. |

Las llamadas usan `fallbacks: "default"` del servidor de Anthropic: si Sonnet declina una petición por políticas de seguridad, otro modelo la atiende automáticamente. La key nunca llega al navegador, y cada consulta se cobra en la cuenta de Anthropic de quien la vinculó.

> **Por qué funciona en hosting compartido:** no hay servidor Node. Cada página es un `index.html` estático (`/trips/`, `/trip/?id=3&tab=mapa`…) y los datos llegan de `api/*.php`. Las peticiones PUT y DELETE viajan como POST con `X-HTTP-Method-Override`, porque algunos hostings las bloquean.

---

## Estructura

```
api/                  Backend PHP
  lib/bootstrap.php   BD, JSON, CORS, autenticación por token, permisos
  lib/resources.php   Campos permitidos y validación de cada tipo de registro
  resource.php        CRUD genérico (vuelos, hospedaje, lugares, actividades…)
  trips.php           Viajes y "bundle" completo de un viaje
  members.php         Invitaciones, unirse, roles, salir
  checklist.php       Checklist en lote: plantillas, desmarcar todo, quitar listos
  lib/migrate.php     Migraciones automáticas del esquema
  files.php           Subida y descarga firmada de documentos
  auth.php            Registro, login, perfil
  ai.php              Asistente: API key, chat, leer boletos, info de lugares
  lib/ai.php          SDK de Claude, cifrado de keys y contexto del viaje
  composer.json       Dependencias PHP (anthropic-ai/sdk + Guzzle) → vendor/
  schema.sql          Esquema de la base de datos
  storage/            Archivos subidos (bloqueado al público)
frontend/             Next.js (App Router) → `out/` estático
  src/app/            Páginas: login, register, trips, trip, join, account
  src/components/     UI, mapas, vistas del viaje y formularios
deploy/               Script que genera el paquete para Hostinger
Dockerfile            Imagen app (build de Next + PHP/Apache)
docker-compose.yml    app + MySQL (+ phpMyAdmin opcional)
```

## Seguridad

- Contraseñas con `password_hash`. Tokens aleatorios de 256 bits guardados como SHA-256 y con caducidad. Límite de intentos de login por IP.
- Cada consulta verifica que perteneces al viaje y tu rol (dueño, editor o solo ver). Todas las consultas usan sentencias preparadas y solo aceptan campos de una lista permitida.
- Los archivos se validan por su contenido real (no por la extensión), se guardan con nombres aleatorios fuera del acceso público y se sirven solo con sesión o con un enlace firmado que vence en 15 min.
- `.htaccess` bloquea `config*.php`, `schema.sql`, `composer.*`, `lib/`, `vendor/` y `storage/`.
- Las API keys de Claude se cifran con AES-256-GCM (clave derivada de `app_secret`) y la API nunca las devuelve completas.
