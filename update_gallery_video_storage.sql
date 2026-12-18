-- ==============================================================
-- ASMA GALLERY VIDEO STORAGE BUCKET & RLS MIGRATION
-- Safe, Idempotent Script for Supabase SQL Editor
-- Enables direct MP4/WebM/MOV video uploads from Admin Gallery
-- ==============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gallery-videos',
  'gallery-videos',
  true,
  52428800, -- 50 MB max per video upload
  ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];

DROP POLICY IF EXISTS "Public can view gallery videos" ON storage.objects;
CREATE POLICY "Public can view gallery videos"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'gallery-videos');

DROP POLICY IF EXISTS "Admins can upload gallery videos" ON storage.objects;
CREATE POLICY "Admins can upload gallery videos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'gallery-videos'
  AND (
    EXISTS (
      SELECT 1 FROM public.admins
      WHERE public.admins.id = auth.uid()
         OR public.admins.email = (auth.jwt() ->> 'email')
    )
    OR (auth.jwt() ->> 'email') = 'admin@asmaonline.in'
  )
);

DROP POLICY IF EXISTS "Admins can update gallery videos" ON storage.objects;
CREATE POLICY "Admins can update gallery videos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'gallery-videos'
  AND (
    EXISTS (
      SELECT 1 FROM public.admins
      WHERE public.admins.id = auth.uid()
         OR public.admins.email = (auth.jwt() ->> 'email')
    )
    OR (auth.jwt() ->> 'email') = 'admin@asmaonline.in'
  )
);

DROP POLICY IF EXISTS "Admins can delete gallery videos" ON storage.objects;
CREATE POLICY "Admins can delete gallery videos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'gallery-videos'
  AND (
    EXISTS (
      SELECT 1 FROM public.admins
      WHERE public.admins.id = auth.uid()
         OR public.admins.email = (auth.jwt() ->> 'email')
    )
    OR (auth.jwt() ->> 'email') = 'admin@asmaonline.in'
  )
);
