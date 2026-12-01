-- CreateTable
CREATE TABLE "BitacoraArmado" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "evento_id" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "avance" TEXT NOT NULL,
    "pendiente" TEXT,
    "observaciones" TEXT,
    "reportado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "created_by" INTEGER,
    "updated_by" INTEGER,

    CONSTRAINT "BitacoraArmado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FotoBitacoraArmado" (
    "id" SERIAL NOT NULL,
    "bitacora_id" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanio" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" INTEGER,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "FotoBitacoraArmado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BitacoraArmado_evento_id_fecha_idx" ON "BitacoraArmado"("evento_id", "fecha");

-- CreateIndex
CREATE INDEX "BitacoraArmado_empresa_id_fecha_idx" ON "BitacoraArmado"("empresa_id", "fecha");

-- CreateIndex
CREATE INDEX "FotoBitacoraArmado_bitacora_id_idx" ON "FotoBitacoraArmado"("bitacora_id");

-- AddForeignKey
ALTER TABLE "BitacoraArmado" ADD CONSTRAINT "BitacoraArmado_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BitacoraArmado" ADD CONSTRAINT "BitacoraArmado_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "Evento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FotoBitacoraArmado" ADD CONSTRAINT "FotoBitacoraArmado_bitacora_id_fkey" FOREIGN KEY ("bitacora_id") REFERENCES "BitacoraArmado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
