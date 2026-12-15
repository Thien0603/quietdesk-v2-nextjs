-- Fix RLS policies for INSERT ... RETURNING * on public.notes
-- Because can_view_note(id) is STABLE, during INSERT ... RETURNING * the newly
-- inserted row may not be visible inside the STABLE function's snapshot.
-- Checking user_id = auth.uid() directly in the policy resolves this cleanly.

DROP POLICY IF EXISTS "notes_select_accessible" ON public.notes;
CREATE POLICY "notes_select_accessible" ON public.notes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_view_note(id));

DROP POLICY IF EXISTS "notes_update_editable" ON public.notes;
CREATE POLICY "notes_update_editable" ON public.notes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.can_edit_note(id))
  WITH CHECK (user_id = auth.uid() OR public.can_edit_note(id));
