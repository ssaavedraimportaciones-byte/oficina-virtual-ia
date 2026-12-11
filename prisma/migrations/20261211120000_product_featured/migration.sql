-- Marca de «oferta del día» por producto (apagada por defecto: nada cambia para los negocios actuales)
ALTER TABLE "products" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
