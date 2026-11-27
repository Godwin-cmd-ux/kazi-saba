-- Add pending and rejected lifecycle states before changing the default in a later migration.
ALTER TYPE "ChemicalSaleStatus" ADD VALUE 'SUBMITTED';
ALTER TYPE "ChemicalSaleStatus" ADD VALUE 'REJECTED';
