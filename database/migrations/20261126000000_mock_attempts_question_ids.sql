-- Mock Space attempts store their paper as question ids, not as a PDF.
--
-- A paper reaches Mock Space only from Past Papers, as a subject plus a list of
-- question ids. Each question is shown as its own pre-rendered image on a grid
-- canvas (see apps/past-papers/scripts/build-question-images.js), so nothing is
-- uploaded to the mock-space-papers bucket for these attempts.
--
--   subject      — the 4-character syllabus code, e.g. '0607'
--   question_ids — the questions on the paper, e.g. {P4-Q001,P4-Q010}; display
--                  order comes from the image manifest, not from this array
--
--   choices      — multiple-choice answers, question id → 'A'..'D'. The other
--                  answers (typed text, pen strokes) reuse the boxes/strokes
--                  columns, each tagged with the question part it belongs to.
--   supplements  — extra lined sheets added under a question image to continue
--                  an answer: [{id, after}]. What is written on them is in
--                  boxes/strokes too.
--   flags        — question ids the student flagged to come back to.
--   part_kinds   — sub-parts the student moved from where their answer was
--                  detected to go: '<question id>#<part>' → 'text' | 'draw'.
--
-- Extra time needs no column: it is part of the timer's duration, and the
-- percentage rides along in the timer JSON (extraPct) to show on the clock.
--
-- Both NULL means a legacy attempt whose PDF lives in mock-space-papers; those
-- expire through api/prune-papers.js like before. The CHECK keeps the pair
-- consistent: an attempt has both or neither, and never an empty id list.

ALTER TABLE public.mock_attempts
  ADD COLUMN subject TEXT,
  ADD COLUMN question_ids TEXT[],
  ADD COLUMN choices JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN supplements JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN part_kinds JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.mock_attempts
  ADD CONSTRAINT mock_attempts_question_paper_check CHECK (
    (subject IS NULL AND question_ids IS NULL)
    OR (
      subject ~ '^[0-9]{4}$'
      AND question_ids IS NOT NULL
      AND cardinality(question_ids) BETWEEN 1 AND 400
    )
  );

ALTER TABLE public.mock_attempts
  ADD CONSTRAINT mock_attempts_choices_check CHECK (jsonb_typeof(choices) = 'object'),
  ADD CONSTRAINT mock_attempts_supplements_check CHECK (jsonb_typeof(supplements) = 'array'),
  ADD CONSTRAINT mock_attempts_flags_check CHECK (jsonb_typeof(flags) = 'array'),
  ADD CONSTRAINT mock_attempts_part_kinds_check CHECK (jsonb_typeof(part_kinds) = 'object');
