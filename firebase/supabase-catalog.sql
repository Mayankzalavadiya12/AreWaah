-- Applied to the approved AreyWaah Supabase Free project. Review before any reuse.
-- Public URLs expose all objects in this bucket. Store garment references only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('arewaah-catalog', 'arewaah-catalog', true, 5242880, array['image/webp'])
on conflict (id) do nothing;

create policy "arewaah approved merchant upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'arewaah-catalog'
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/arewaah'
  and (select auth.jwt()->>'aud') = 'arewaah'
  and (select auth.jwt()->>'merchant') = 'true'
  and (select auth.jwt()->>'email_verified') = 'true'
  and name ~ '^merchants/[A-Za-z0-9_-]{1,128}/catalog/[a-f0-9]{40}[.]webp$'
  and (storage.foldername(name))[2] = (select auth.jwt()->>'sub')
);

-- No listing, overwrite or deletion policy is installed. Public URL downloads
-- work without SELECT. Review a separate cleanup workflow for orphaned objects.
