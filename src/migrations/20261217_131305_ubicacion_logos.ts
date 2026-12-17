import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_sitio_logo_menu" AS ENUM('comercializadora', 'desarrolladora', 'proyecto', 'nombre');
  CREATE TYPE "public"."enum_sitio_logo_intro" AS ENUM('proyecto', 'comercializadora', 'desarrolladora', 'nombre');
  CREATE TYPE "public"."enum_sitio_logo_intro_variante" AS ENUM('oscuro', 'claro');
  ALTER TABLE "sitio" ADD COLUMN "logo_claro_id" integer;
  ALTER TABLE "sitio" ADD COLUMN "logo_menu" "enum_sitio_logo_menu" DEFAULT 'comercializadora';
  ALTER TABLE "sitio" ADD COLUMN "logo_intro" "enum_sitio_logo_intro" DEFAULT 'proyecto';
  ALTER TABLE "sitio" ADD COLUMN "logo_intro_variante" "enum_sitio_logo_intro_variante" DEFAULT 'oscuro';
  ALTER TABLE "sitio" ADD CONSTRAINT "sitio_logo_claro_id_media_id_fk" FOREIGN KEY ("logo_claro_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "sitio_logo_claro_idx" ON "sitio" USING btree ("logo_claro_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sitio" DROP CONSTRAINT "sitio_logo_claro_id_media_id_fk";
  
  DROP INDEX "sitio_logo_claro_idx";
  ALTER TABLE "sitio" DROP COLUMN "logo_claro_id";
  ALTER TABLE "sitio" DROP COLUMN "logo_menu";
  ALTER TABLE "sitio" DROP COLUMN "logo_intro";
  ALTER TABLE "sitio" DROP COLUMN "logo_intro_variante";
  DROP TYPE "public"."enum_sitio_logo_menu";
  DROP TYPE "public"."enum_sitio_logo_intro";
  DROP TYPE "public"."enum_sitio_logo_intro_variante";`)
}
