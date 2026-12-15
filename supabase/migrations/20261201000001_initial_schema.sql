-- ============================================================================
-- TDTU Notes v2 — Initial PostgreSQL & Supabase Schema
-- Region khuyen nghi: Singapore (ap-southeast-1)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (Dong bo tu auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT 'Người dùng mới',
  avatar_url text,
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  font_size text NOT NULL DEFAULT 'normal' CHECK (font_size IN ('small', 'normal', 'large')),
  reading_font text NOT NULL DEFAULT 'sans' CHECK (reading_font IN ('sans', 'serif')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. FOLDERS (Thu muc to chuc ghi chu)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  parent_id uuid REFERENCES public.folders(id) ON DELETE SET NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_folders_user_position
  ON public.folders(user_id, position, created_at);

-- ----------------------------------------------------------------------------
-- 3. NOTES (Yjs CRDT state + Tiptap JSON + Vietnamese FTS + Soft Delete)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  folder_id uuid REFERENCES public.folders(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Ghi chú chưa có tên',
  ydoc_state bytea,
  content_json jsonb NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  content_text text NOT NULL DEFAULT '',
  search_vector tsvector,
  pinned_at timestamptz,
  deleted_at timestamptz,
  password_hash text,
  public_share_token text UNIQUE,
  public_share_role text CHECK (public_share_role IN ('viewer', 'editor')),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notes_owner_listing
  ON public.notes(user_id, deleted_at, pinned_at DESC NULLS LAST, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_notes_folder
  ON public.notes(folder_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notes_search_vector
  ON public.notes USING GIN(search_vector);

CREATE INDEX IF NOT EXISTS idx_notes_public_token
  ON public.notes(public_share_token) WHERE public_share_token IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. TAGS & NOTE_TAGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  color_token text NOT NULL DEFAULT 'cobalt'
    CHECK (color_token IN ('cobalt', 'sage', 'amber', 'rose', 'plum', 'slate')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS public.note_tags (
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, tag_id)
);

-- ----------------------------------------------------------------------------
-- 5. NOTE SHARES (Phan quyen viewer / editor)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.note_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_email text NOT NULL,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'editor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(note_id, invited_email)
);

CREATE INDEX IF NOT EXISTS idx_note_shares_user
  ON public.note_shares(user_id, note_id);

-- ----------------------------------------------------------------------------
-- 6. NOTE VERSIONS (Lich su phien ban ghi chu)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.note_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  snapshot_ydoc bytea,
  content_json jsonb NOT NULL,
  title text NOT NULL,
  summary text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_note_versions_note_created
  ON public.note_versions(note_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. NOTE ATTACHMENTS (Anh dinh kem tren Supabase Storage)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.note_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_note_attachments_note
  ON public.note_attachments(note_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. TRIGGERS: updated_at, Vietnamese FTS search_vector, auto-profile
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_note_search_vector()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.search_vector = to_tsvector(
    'simple',
    unaccent(coalesce(NEW.title, '') || ' ' || coalesce(NEW.content_text, ''))
  );
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_folders_updated_at ON public.folders;
CREATE TRIGGER trg_folders_updated_at
  BEFORE UPDATE ON public.folders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_notes_search_and_updated ON public.notes;
CREATE TRIGGER trg_notes_search_and_updated
  BEFORE INSERT OR UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.update_note_search_vector();

-- Tu dong tao profile va gan note_shares dang cho theo email khi user moi dang ky
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    coalesce(NEW.email, ''),
    coalesce(NEW.raw_user_meta_data ->> 'display_name', split_part(coalesce(NEW.email, 'User'), '@', 1)),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

  UPDATE public.note_shares
  SET user_id = NEW.id
  WHERE lower(invited_email) = lower(coalesce(NEW.email, ''))
    AND user_id IS NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 9. SECURITY HELPER FUNCTIONS (SECURITY DEFINER tranh de quy RLS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_note_owner(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes
    WHERE id = p_note_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.note_shares s
          WHERE s.note_id = n.id
            AND s.user_id = auth.uid()
            AND n.deleted_at IS NULL
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.note_shares s
          WHERE s.note_id = n.id
            AND s.user_id = auth.uid()
            AND s.role = 'editor'
            AND n.deleted_at IS NULL
        )
      )
  );
$$;

-- Ham tim kiem tieng Viet ho tro khong dau (unaccent)
CREATE OR REPLACE FUNCTION public.search_notes(p_query text)
RETURNS SETOF public.notes
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT n.*
  FROM public.notes n
  WHERE n.deleted_at IS NULL
    AND public.can_view_note(n.id)
    AND (
      trim(coalesce(p_query, '')) = ''
      OR n.search_vector @@ plainto_tsquery('simple', unaccent(p_query))
      OR unaccent(n.title) ILIKE '%' || unaccent(p_query) || '%'
      OR unaccent(n.content_text) ILIKE '%' || unaccent(p_query) || '%'
    )
  ORDER BY n.pinned_at DESC NULLS LAST, n.updated_at DESC
  LIMIT 50;
$$;

-- ----------------------------------------------------------------------------
-- 10. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_attachments ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Folders
DROP POLICY IF EXISTS "folders_owner_all" ON public.folders;
CREATE POLICY "folders_owner_all" ON public.folders
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Notes
DROP POLICY IF EXISTS "notes_select_accessible" ON public.notes;
CREATE POLICY "notes_select_accessible" ON public.notes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_view_note(id));

DROP POLICY IF EXISTS "notes_insert_owner" ON public.notes;
CREATE POLICY "notes_insert_owner" ON public.notes
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "notes_update_editable" ON public.notes;
CREATE POLICY "notes_update_editable" ON public.notes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.can_edit_note(id))
  WITH CHECK (user_id = auth.uid() OR public.can_edit_note(id));

DROP POLICY IF EXISTS "notes_delete_owner" ON public.notes;
CREATE POLICY "notes_delete_owner" ON public.notes
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Tags
DROP POLICY IF EXISTS "tags_owner_all" ON public.tags;
CREATE POLICY "tags_owner_all" ON public.tags
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Note Tags (Chi chu so huu ghi chu gan/go tag cua minh)
DROP POLICY IF EXISTS "note_tags_select_accessible" ON public.note_tags;
CREATE POLICY "note_tags_select_accessible" ON public.note_tags
  FOR SELECT TO authenticated
  USING (public.can_view_note(note_id));

DROP POLICY IF EXISTS "note_tags_owner_write" ON public.note_tags;
CREATE POLICY "note_tags_owner_write" ON public.note_tags
  FOR ALL TO authenticated
  USING (public.is_note_owner(note_id))
  WITH CHECK (public.is_note_owner(note_id));

-- Note Shares
DROP POLICY IF EXISTS "note_shares_select_involved" ON public.note_shares;
CREATE POLICY "note_shares_select_involved" ON public.note_shares
  FOR SELECT TO authenticated
  USING (public.is_note_owner(note_id) OR user_id = auth.uid());

DROP POLICY IF EXISTS "note_shares_owner_write" ON public.note_shares;
CREATE POLICY "note_shares_owner_write" ON public.note_shares
  FOR ALL TO authenticated
  USING (public.is_note_owner(note_id))
  WITH CHECK (public.is_note_owner(note_id));

-- Note Versions
DROP POLICY IF EXISTS "note_versions_select_accessible" ON public.note_versions;
CREATE POLICY "note_versions_select_accessible" ON public.note_versions
  FOR SELECT TO authenticated
  USING (public.can_view_note(note_id));

DROP POLICY IF EXISTS "note_versions_insert_editable" ON public.note_versions;
CREATE POLICY "note_versions_insert_editable" ON public.note_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_note(note_id));

-- Note Attachments
DROP POLICY IF EXISTS "note_attachments_select_accessible" ON public.note_attachments;
CREATE POLICY "note_attachments_select_accessible" ON public.note_attachments
  FOR SELECT TO authenticated
  USING (public.can_view_note(note_id));

DROP POLICY IF EXISTS "note_attachments_insert_editable" ON public.note_attachments;
CREATE POLICY "note_attachments_insert_editable" ON public.note_attachments
  FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_note(note_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS "note_attachments_delete_owner_or_uploader" ON public.note_attachments;
CREATE POLICY "note_attachments_delete_owner_or_uploader" ON public.note_attachments
  FOR DELETE TO authenticated
  USING (public.is_note_owner(note_id) OR user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 11. STORAGE BUCKETS & POLICIES (note-assets, avatars)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('note-assets', 'note-assets', false),
  ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_owner_write" ON storage.objects;
CREATE POLICY "avatars_owner_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "note_assets_authenticated_read" ON storage.objects;
CREATE POLICY "note_assets_authenticated_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'note-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND public.can_view_note(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "note_assets_editable_insert" ON storage.objects;
CREATE POLICY "note_assets_editable_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'note-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND public.can_edit_note(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "note_assets_owner_delete" ON storage.objects;
CREATE POLICY "note_assets_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'note-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND public.is_note_owner(((storage.foldername(name))[1])::uuid)
  );

-- ----------------------------------------------------------------------------
-- 12. REALTIME PUBLICATION & PRIVATE CHANNEL AUTHORIZATION
-- Topic convention: 'note:<note_uuid>'
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notes;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.note_shares;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.note_attachments;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'realtime' AND table_name = 'messages'
  ) THEN
    BEGIN
      EXECUTE 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY';
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;

    BEGIN
      EXECUTE 'DROP POLICY IF EXISTS "realtime_note_select" ON realtime.messages';
      EXECUTE $policy$
        CREATE POLICY "realtime_note_select" ON realtime.messages
        FOR SELECT TO authenticated
        USING (
          realtime.topic() LIKE 'note:%'
          AND split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f-]{36}$'
          AND public.can_view_note(split_part(realtime.topic(), ':', 2)::uuid)
        )
      $policy$;

      EXECUTE 'DROP POLICY IF EXISTS "realtime_note_insert" ON realtime.messages';
      EXECUTE $policy$
        CREATE POLICY "realtime_note_insert" ON realtime.messages
        FOR INSERT TO authenticated
        WITH CHECK (
          realtime.topic() LIKE 'note:%'
          AND split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f-]{36}$'
          AND public.can_edit_note(split_part(realtime.topic(), ':', 2)::uuid)
        )
      $policy$;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Bo qua chinh sua policy tren realtime.messages (can quyen supabase_admin).';
    END;
  END IF;
END $$;
