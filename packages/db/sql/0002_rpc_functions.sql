-- Atomic SM-2 spaced repetition review submission (single HTTP round-trip transaction)
CREATE OR REPLACE FUNCTION submit_review_tx(
  p_user_id text,
  p_item_id uuid,
  p_quality integer,
  p_idempotency_key text,
  p_now timestamptz DEFAULT NOW()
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
  v_next_review_at timestamptz;
BEGIN
  IF p_quality NOT IN (1, 3, 5) THEN
    RAISE EXCEPTION 'Invalid review quality: %', p_quality;
  END IF;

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
    v_next_mastery := 'new';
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

    IF (p_quality = 5 AND v_next_reps >= 3 AND v_next_interval >= 6)
       OR (p_quality = 3 AND v_next_reps >= 4 AND v_next_interval >= 14) THEN
      v_next_mastery := 'confident';
    ELSE
      v_next_mastery := 'practicing';
    END IF;
  END IF;

  v_next_review_at := p_now + make_interval(days => v_next_interval);

  INSERT INTO review_logs (
    item_id, user_id, idempotency_key, quality,
    previous_mastery, new_mastery, previous_interval, new_interval, reviewed_at
  )
  VALUES (
    v_item.id, p_user_id, p_idempotency_key, p_quality,
    v_item.mastery_level, v_next_mastery, v_item.interval, v_next_interval, p_now
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;

  RETURN QUERY
    UPDATE items
    SET
      easiness_factor = v_next_ef,
      interval = v_next_interval,
      repetitions = v_next_reps,
      mastery_level = v_next_mastery,
      last_reviewed_at = p_now,
      next_review_at = v_next_review_at,
      version = version + 1
    WHERE id = v_item.id AND user_id = p_user_id
    RETURNING *;
END;
$$ LANGUAGE plpgsql;
