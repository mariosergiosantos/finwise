-- Remove type column from institutions (already applied)
-- ALTER TABLE institutions DROP COLUMN "type";

-- Create institution_products table
CREATE TABLE institution_products (
  id               UUID NOT NULL,
  institution_id   UUID NOT NULL,
  type             VARCHAR(20) NOT NULL,
  nickname         VARCHAR(100),
  created_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT institution_products_pkey PRIMARY KEY (id),
  CONSTRAINT institution_products_institution_id_fkey
    FOREIGN KEY (institution_id) REFERENCES institutions(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- Index
CREATE INDEX institution_products_institution_id_idx ON institution_products(institution_id);
