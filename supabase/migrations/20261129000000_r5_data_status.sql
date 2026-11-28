-- R5: data status (AGENTS.md section 7, golden rule 2).
--
-- How sure a number is: real (from a document or a count), informed (someone
-- said it), simulated (estimated; "estimado" on screen), missing (unknown, no
-- number is shown). The weakest status of any input propagates to the result.
--
-- The order is the meaning: from strongest to weakest, so max(status) is the
-- weakest. Do not reorder. A new value goes in only on purpose, with
-- BEFORE/AFTER, and lib/data-status.ts changes with it (a unit test compares
-- the two).
--
-- max() over zero rows is null, not missing: every aggregate uses
-- coalesce(max(status), 'missing'), like weakestStatus([]) in lib/data-status.ts.
--
-- No table uses it yet (R7 is the first). Types need no grants: any role that
-- can read a column can read its enum.

create type public.data_status as enum ('real', 'informed', 'simulated', 'missing');

comment on type public.data_status is
  'How sure a number is, strongest to weakest. max() is the weakest; aggregates use coalesce(max(status), ''missing''). Do not reorder.';
