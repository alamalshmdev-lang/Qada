BEGIN;

ALTER TABLE public.attendance_challenges
DROP CONSTRAINT IF EXISTS attendance_challenges_created_by_fkey;

ALTER TABLE public.attendance_challenges
ADD CONSTRAINT attendance_challenges_created_by_fkey
FOREIGN KEY (created_by)
REFERENCES public.user_chefs(id)
NOT VALID;

COMMIT;
