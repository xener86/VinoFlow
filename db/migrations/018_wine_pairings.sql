-- Accords préparés la nuit : pour chaque vin, les familles de plats qui lui vont
-- (clés de backend/src/pairings/families.js), avec une note et une phrase.

CREATE TABLE IF NOT EXISTS wine_pairings (
  wine_id uuid NOT NULL REFERENCES wines(id) ON DELETE CASCADE,
  family text NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 3), -- 1 possible, 2 bon, 3 remarquable
  reason text NOT NULL,
  PRIMARY KEY (wine_id, family)
);

CREATE INDEX IF NOT EXISTS wine_pairings_family_idx ON wine_pairings (family);

-- Empreinte de la fiche au moment de la préparation : un vin n'est refait que si elle change.
ALTER TABLE wines ADD COLUMN IF NOT EXISTS pairings_fingerprint text;
-- Dernier essai (réussi ou non) ; prochain essai permis après une prise en charge ou un échec.
ALTER TABLE wines ADD COLUMN IF NOT EXISTS pairings_at timestamptz;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS pairings_next_check_at timestamptz;
