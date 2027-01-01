# JobTrack AI backend image: Laravel 12 served by FrankenPHP (Caddy + PHP 8.3 in one process).
# The same image runs the API, the queue worker and the scheduler; Compose picks the command.
# Week 9 hardens this file for production rather than replacing it.

FROM dunglas/frankenphp:1-php8.3

# PHP extensions Laravel and Postgres need. (Redis uses predis: no extension, see ADR 0003.)
RUN install-php-extensions pdo_pgsql pcntl intl zip opcache

# Let PHP accept files over our 2 MB resume limit, so users get our message and not PHP's.
COPY docker/php/uploads.ini $PHP_INI_DIR/conf.d/zz-uploads.ini

# Log PHP's own errors; never print them into an API response.
COPY docker/php/errors.ini $PHP_INI_DIR/conf.d/zz-errors.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# 1) Dependencies first: this layer is rebuilt only when composer.json/composer.lock change.
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-scripts --no-autoloader --prefer-dist

# 2) Then the application code.
COPY . .
RUN composer dump-autoload --optimize --no-dev \
    && php artisan package:discover --ansi \
    && chown -R www-data:www-data storage bootstrap/cache

# Caddy listens on port 80 and serves Laravel from /app/public (the image's default document root).
ENV SERVER_NAME=:80
EXPOSE 80
