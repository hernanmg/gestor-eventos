-- AlterTable
ALTER TABLE "LineaGastoEspacio" ADD COLUMN     "partes_iguales" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pagado_por_parte_id" INTEGER;

-- AddForeignKey
ALTER TABLE "LineaGastoEspacio" ADD CONSTRAINT "LineaGastoEspacio_pagado_por_parte_id_fkey" FOREIGN KEY ("pagado_por_parte_id") REFERENCES "ParteEspacio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "GastoTipoEspacio" ADD COLUMN     "partes_iguales" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pagado_por_parte_id" INTEGER;
