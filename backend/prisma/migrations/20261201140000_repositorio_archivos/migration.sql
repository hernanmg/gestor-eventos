-- CreateEnum
CREATE TYPE "AmbitoArchivo" AS ENUM ('EMPRESA', 'EVENTO', 'PROVEEDOR', 'FACTURA', 'EMPLEADO');

-- CreateTable
CREATE TABLE "Archivo" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "ambito" "AmbitoArchivo" NOT NULL,
    "evento_id" INTEGER,
    "proveedor_id" INTEGER,
    "factura_id" INTEGER,
    "empleado_id" INTEGER,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "descripcion" TEXT,
    "confidencial" BOOLEAN NOT NULL DEFAULT false,
    "almacen" TEXT NOT NULL,
    "clave" TEXT,
    "url" TEXT,
    "mime" TEXT,
    "tamanio" INTEGER NOT NULL DEFAULT 0,
    "sha256" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "created_by" INTEGER,
    "updated_by" INTEGER,

    CONSTRAINT "Archivo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContenidoArchivo" (
    "archivo_id" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "ContenidoArchivo_pkey" PRIMARY KEY ("archivo_id")
);

-- CreateIndex
CREATE INDEX "Archivo_empresa_id_ambito_idx" ON "Archivo"("empresa_id", "ambito");

-- CreateIndex
CREATE INDEX "Archivo_evento_id_idx" ON "Archivo"("evento_id");

-- CreateIndex
CREATE INDEX "Archivo_proveedor_id_idx" ON "Archivo"("proveedor_id");

-- CreateIndex
CREATE INDEX "Archivo_factura_id_idx" ON "Archivo"("factura_id");

-- CreateIndex
CREATE INDEX "Archivo_empleado_id_idx" ON "Archivo"("empleado_id");

-- AddForeignKey
ALTER TABLE "Archivo" ADD CONSTRAINT "Archivo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Archivo" ADD CONSTRAINT "Archivo_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "Evento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Archivo" ADD CONSTRAINT "Archivo_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "Proveedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Archivo" ADD CONSTRAINT "Archivo_factura_id_fkey" FOREIGN KEY ("factura_id") REFERENCES "Factura"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Archivo" ADD CONSTRAINT "Archivo_empleado_id_fkey" FOREIGN KEY ("empleado_id") REFERENCES "Empleado"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContenidoArchivo" ADD CONSTRAINT "ContenidoArchivo_archivo_id_fkey" FOREIGN KEY ("archivo_id") REFERENCES "Archivo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

