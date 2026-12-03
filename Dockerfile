# syntax=docker/dockerfile:1
# ----------------------------------------------------------------------
#  BuchinTravel · imagen todo-en-uno (sitio estático Next.js + API PHP)
#  Replica el entorno de Hostinger compartido: Apache + PHP + .htaccess
# ----------------------------------------------------------------------

# 1) Compila el frontend como sitio 100% estático (carpeta out/)
FROM node:24-alpine AS web
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# 2) Dependencias PHP: SDK oficial de Claude (anthropic-ai/sdk) + Guzzle
FROM composer:2 AS php-deps
WORKDIR /app
COPY api/composer.json api/composer.lock ./
RUN composer install --no-dev --no-progress --optimize-autoloader --ignore-platform-req=ext-*

# 3) Servidor PHP + Apache
FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql bcmath \
 && a2enmod rewrite headers expires \
 && rm -rf /var/lib/apt/lists/*
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/zz-buchintravel.ini

WORKDIR /var/www/html
COPY --from=web /app/out/ ./
COPY api/ ./api/
COPY --from=php-deps /app/vendor ./api/vendor
RUN rm -f ./api/config.local.php \
 && cp ./api/lib/.htaccess ./api/vendor/.htaccess \
 && mkdir -p ./api/storage/uploads \
 && chown -R www-data:www-data ./api/storage

VOLUME ["/var/www/html/api/storage"]
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD php -r 'exit(@file_get_contents("http://127.0.0.1/api/health.php") ? 0 : 1);'
