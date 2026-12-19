import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_segundo_factor_metodo" AS ENUM('totp', 'email');
  ALTER TABLE "users" ADD COLUMN "segundo_factor_metodo" "enum_users_segundo_factor_metodo";
  ALTER TABLE "users" ADD COLUMN "segundo_factor_secreto" varchar;
  ALTER TABLE "users" ADD COLUMN "segundo_factor_ultimo_paso" numeric;
  ALTER TABLE "users" ADD COLUMN "segundo_factor_actualizado" timestamp(3) with time zone;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" DROP COLUMN "segundo_factor_metodo";
  ALTER TABLE "users" DROP COLUMN "segundo_factor_secreto";
  ALTER TABLE "users" DROP COLUMN "segundo_factor_ultimo_paso";
  ALTER TABLE "users" DROP COLUMN "segundo_factor_actualizado";
  DROP TYPE "public"."enum_users_segundo_factor_metodo";`)
}
