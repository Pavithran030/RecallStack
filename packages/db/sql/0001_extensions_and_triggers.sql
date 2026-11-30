-- Enable required Postgres extensions on Neon
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram index on item titles for code/flag/partial token matching
CREATE INDEX IF NOT EXISTS items_title_trgm_idx
  ON items USING gin (title gin_trgm_ops)
  WHERE deleted_at IS NULL;

-- Weighted dual-config FTS vector + automatic updated_at trigger
-- Keeps both stemmed English terms and exact symbols/CLI flags ('simple')
CREATE OR REPLACE FUNCTION items_search_vector_and_timestamp()
RETURNS trigger AS $$
DECLARE
  tags_text text;
BEGIN
  NEW.updated_at := COALESCE(NEW.updated_at, NOW());
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();
  END IF;

  tags_text := array_to_string(COALESCE(NEW.tags, '{}'::text[]), ' ');

  NEW.search_vector :=
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', tags_text), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.content, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(NEW.code_snippet, '')), 'D');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_items_search_vector_and_timestamp ON items;
CREATE TRIGGER trg_items_search_vector_and_timestamp
  BEFORE INSERT OR UPDATE ON items
  FOR EACH ROW
  EXECUTE FUNCTION items_search_vector_and_timestamp();
