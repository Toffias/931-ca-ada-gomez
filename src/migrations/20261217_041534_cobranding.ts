import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sitio" ADD COLUMN "desarrolladora_logo_claro_id" integer;
  ALTER TABLE "sitio" ADD COLUMN "comercializadora_nombre" varchar;
  ALTER TABLE "sitio" ADD COLUMN "comercializadora_web" varchar;
  ALTER TABLE "sitio" ADD COLUMN "comercializadora_logo_id" integer;
  ALTER TABLE "sitio" ADD COLUMN "comercializadora_logo_claro_id" integer;
  ALTER TABLE "sitio_locales" ADD COLUMN "desarrolladora_etiqueta" varchar;
  ALTER TABLE "sitio_locales" ADD COLUMN "comercializadora_etiqueta" varchar;
  ALTER TABLE "sitio" ADD CONSTRAINT "sitio_desarrolladora_logo_claro_id_media_id_fk" FOREIGN KEY ("desarrolladora_logo_claro_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "sitio" ADD CONSTRAINT "sitio_comercializadora_logo_id_media_id_fk" FOREIGN KEY ("comercializadora_logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "sitio" ADD CONSTRAINT "sitio_comercializadora_logo_claro_id_media_id_fk" FOREIGN KEY ("comercializadora_logo_claro_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "sitio_desarrolladora_desarrolladora_logo_claro_idx" ON "sitio" USING btree ("desarrolladora_logo_claro_id");
  CREATE INDEX "sitio_comercializadora_comercializadora_logo_idx" ON "sitio" USING btree ("comercializadora_logo_id");
  CREATE INDEX "sitio_comercializadora_comercializadora_logo_claro_idx" ON "sitio" USING btree ("comercializadora_logo_claro_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sitio" DROP CONSTRAINT "sitio_desarrolladora_logo_claro_id_media_id_fk";
  
  ALTER TABLE "sitio" DROP CONSTRAINT "sitio_comercializadora_logo_id_media_id_fk";
  
  ALTER TABLE "sitio" DROP CONSTRAINT "sitio_comercializadora_logo_claro_id_media_id_fk";
  
  DROP INDEX "sitio_desarrolladora_desarrolladora_logo_claro_idx";
  DROP INDEX "sitio_comercializadora_comercializadora_logo_idx";
  DROP INDEX "sitio_comercializadora_comercializadora_logo_claro_idx";
  ALTER TABLE "sitio" DROP COLUMN "desarrolladora_logo_claro_id";
  ALTER TABLE "sitio" DROP COLUMN "comercializadora_nombre";
  ALTER TABLE "sitio" DROP COLUMN "comercializadora_web";
  ALTER TABLE "sitio" DROP COLUMN "comercializadora_logo_id";
  ALTER TABLE "sitio" DROP COLUMN "comercializadora_logo_claro_id";
  ALTER TABLE "sitio_locales" DROP COLUMN "desarrolladora_etiqueta";
  ALTER TABLE "sitio_locales" DROP COLUMN "comercializadora_etiqueta";`)
}
