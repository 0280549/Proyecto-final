-- Solo para el PostgreSQL LOCAL de desarrollo (deploy/docker-compose.dev.yml).
-- schema.sql crea el esquema "public", que ya existe en una BD nueva; se descarta antes.
DROP SCHEMA IF EXISTS public CASCADE;
\i /schema/schema.sql
\i /schema/migrations/001_etiquetas_eliminadas_no_cuentan.sql
