-- RGM-17. Migración personalizada: datos, no esquema. Los repositorios que ya
-- existían se trajeron enteros (alta por URL, o `IMPORT_REPOSITORY` tras las
-- estrellas) o se refrescaron con un push ya traído (RGM-16), así que sus
-- detalles están al día a fecha de su último refresco. Los que solo tienen la
-- metadata de un listado (sin README ni lenguajes) quedan en null y se piden
-- enteros la próxima vez que alguien los guarde o los refresque.
UPDATE "repositories" SET "details_fetched_at" = "metadata_refreshed_at"
WHERE "readme" IS NOT NULL OR "languages" <> '{}'::jsonb;
