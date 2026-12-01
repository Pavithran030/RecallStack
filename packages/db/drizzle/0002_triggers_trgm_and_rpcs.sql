CREATE INDEX IF NOT EXISTS items_title_trgm_idx
  ON items USING gin (title gin_trgm_ops)
  WHERE deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS items_code_trgm_idx
  ON items USING gin (code_snippet gin_trgm_ops)
  WHERE deleted_at IS NULL AND code_snippet IS NOT NULL;
--> statement-breakpoint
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
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_items_search_vector_and_timestamp ON items;
--> statement-breakpoint
CREATE TRIGGER trg_items_search_vector_and_timestamp
  BEFORE INSERT OR UPDATE ON items
  FOR EACH ROW
  EXECUTE FUNCTION items_search_vector_and_timestamp();
--> statement-breakpoint
DROP FUNCTION IF EXISTS submit_review_tx(text, uuid, integer, text, timestamptz);
--> statement-breakpoint
DROP FUNCTION IF EXISTS submit_review_tx(text, uuid, integer, text);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION submit_review_tx(
  p_user_id text,
  p_item_id uuid,
  p_quality integer,
  p_idempotency_key text,
  p_reviewed_at timestamptz DEFAULT NOW()
)
RETURNS SETOF items AS $$
DECLARE
  v_item items%ROWTYPE;
  v_existing_log review_logs%ROWTYPE;
  v_prev_ef real;
  v_delta real;
  v_next_ef real;
  v_next_reps integer;
  v_next_interval integer;
  v_next_mastery text;
  v_at timestamptz;
  v_next_review_at timestamptz;
BEGIN
  IF p_quality NOT IN (1, 3, 5) THEN
    RAISE EXCEPTION 'Invalid review quality: %', p_quality;
  END IF;

  -- Clamp client-supplied review timestamp cleanly within [now - 14d, now] (R-02)
  v_at := LEAST(GREATEST(COALESCE(p_reviewed_at, NOW()), NOW() - INTERVAL '14 days'), NOW());

  -- Idempotent replay check for offline review retries
  SELECT * INTO v_existing_log
  FROM review_logs
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN QUERY
      SELECT * FROM items
      WHERE id = v_existing_log.item_id AND user_id = p_user_id AND deleted_at IS NULL;
    RETURN;
  END IF;

  SELECT * INTO v_item
  FROM items
  WHERE id = p_item_id AND user_id = p_user_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_prev_ef := COALESCE(v_item.easiness_factor, 2.5);
  v_delta := 0.1 - (5 - p_quality) * (0.08 + (5 - p_quality) * 0.02);
  v_next_ef := ROUND(GREATEST(1.3, v_prev_ef + v_delta)::numeric, 2)::real;

  IF p_quality = 1 THEN
    v_next_reps := 0;
    v_next_interval := 1;
    IF v_item.mastery_level = 'new' THEN
      v_next_mastery := 'new';
    ELSE
      v_next_mastery := 'relearning';
    END IF;
  ELSE
    v_next_reps := v_item.repetitions + 1;
    IF v_next_reps = 1 THEN
      v_next_interval := 1;
    ELSIF v_next_reps = 2 THEN
      IF p_quality = 3 THEN
        v_next_interval := 3;
      ELSE
        v_next_interval := 6;
      END IF;
    ELSE
      IF p_quality = 3 THEN
        v_next_interval := GREATEST(1, ROUND(v_item.interval * GREATEST(1.3, v_next_ef - 0.15))::integer);
      ELSE
        v_next_interval := GREATEST(1, ROUND(v_item.interval * v_next_ef)::integer);
      END IF;
    END IF;

    v_next_interval := LEAST(365, v_next_interval);

    IF (p_quality = 5 AND v_next_reps >= 3 AND v_next_interval >= 6)
       OR (p_quality = 3 AND v_next_reps >= 4 AND v_next_interval >= 14) THEN
      v_next_mastery := 'confident';
    ELSE
      v_next_mastery := 'practicing';
    END IF;
  END IF;

  v_next_review_at := v_at + make_interval(days => v_next_interval);

  INSERT INTO review_logs (
    item_id, user_id, idempotency_key, quality,
    previous_mastery, new_mastery, previous_interval, new_interval, reviewed_at
  )
  VALUES (
    v_item.id, p_user_id, p_idempotency_key, p_quality,
    v_item.mastery_level, v_next_mastery, v_item.interval, v_next_interval, v_at
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;

  RETURN QUERY
    UPDATE items
    SET
      easiness_factor = v_next_ef,
      interval = v_next_interval,
      repetitions = v_next_reps,
      mastery_level = v_next_mastery,
      last_reviewed_at = v_at,
      next_review_at = v_next_review_at,
      version = version + 1
    WHERE id = v_item.id AND user_id = p_user_id
    RETURNING *;
END;
$$ LANGUAGE plpgsql;
