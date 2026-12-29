-- RESPUESTA 1-3.docx, 28/12/2026: date is not required for official regional references.
-- Only the verified ownerless official sources qualify. No source records or authorizations are modified.
create or replace function public.review_soil_sample(p_id uuid,p_revision int,p_fields jsonb,p_notes text,p_action text)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  select * into saved from public.soil_analyses where id=p_id for update;
  if not found or not private.can_manage_soil(saved.crop_id,saved.created_by) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if saved.revision<>p_revision then raise exception 'La muestra cambió. Vuelve a consultarla.' using errcode='40001'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Indica la justificación' using errcode='22023'; end if;
  if p_action='validate' then
    if not exists(select 1 from jsonb_array_elements(p_fields) f where jsonb_typeof(f->'value')='number'
      and coalesce(f->>'kind','reported')<>'interpretation') or exists(select 1 from jsonb_array_elements(p_fields) f
      where nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null or nullif(trim(f->>'table'),'') is null
      or coalesce(jsonb_typeof(f->'value'),'null') not in ('number','string','null')) then
      raise exception 'Registra resultados numéricos con unidad y origen de la tabla' using errcode='22023';
    end if;
    update public.soil_analyses set review_status='validated',validated_parameters=p_fields,validated_by=auth.uid(),validated_at=now(),
      review_notes=p_notes,reference_authorized_at=null,reference_authorized_by=null where id=p_id returning * into saved;
  elsif p_action='enable' then
    if saved.sample_type<>'reference' or saved.review_status<>'validated' or saved.latitude is null or saved.longitude is null or saved.altitude_m is null
      or (saved.sampled_on is null and not (saved.owner_id is null and saved.crop_id is null and coalesce(saved.source_sha256,'') in ('059a50e05a54cddd32effe2c726118efe507c14af0a84fe3be167efb693b0cd6', '11a16f80f4a76421186f615f0f40e9398524ea664fabfc0004c1ea61a7e07e00', '177217c29e53016eb9bcdb336842f6b7339c197a45150bac5372479ed4521752', '17b8bfb0bd3f125c3a459401e209562fdb677bb798b4beaaf679b36be438ab89', '2ced71dff0e22152e1deb920810e8f16feef482061e3f33b789bc31e2dd8386b', '364dd9ecb1350406c72e630b429fd54bc59c450b5fa3a898cd11b5da3314b343', '3883a01861ad741fd404e794138b21792ecbf235a211bb0b52268b5c1d5e0655', '3f6ebdc4c0de28b689bfd945c3cd10495ee3edaf84052405c2143db09aefec7c', '47a0a650c576aee896cf1d95e7ce523bc906ebc8bcb5c8cb70eea9fda2b172cb', '592628e4802ae07c4a12cff54c8110d6e92ff5845cb331672dc0d892222e76b8', '809daa701c431f53c7fbfe484d17e4e78c5f95c313bfc5cd29b9d4e5e4f6a08f', '90dffe3be376ba362e1a43574535b1710aa6a36f08e8abbd5b3553bca8f52956', '9895f451502e99a8093a3bf0a5949fbaab2dc56574b81a7028d6b596f702498f', '9d470558e662beb0da9f1f8ee1a73c6b48f38cfcc4e37a2bd18003173af9cc6d', 'a0cac69918a88df9cea7c019e3be71c94691b5f99275d4d9d51667f8fe5839a6', 'a4458d6116289eea22aef86a91389052b72774d8a2f81ad019b41c04c2aa8438', 'a8d5dad28a6d66db10b69aff009d59502919ce65db66f5fc9a0774fb0621d506', 'b825af941c30120be31bee3c021ef32ec16c93f1898bf48c5aa1b6d97a26c8f3', 'ba0863f88146fa5e2d2590ffb801d3abb798c98fbbeeb15ad7f1faa6620dfaba', 'd788e472a6bdce4005b76ea04bd43af46e01b9628e5604271b4cd6522a2125e9', 'ee373c6f9bc320e86740275593f2d61a1cae15b91336e319b2537d794510a9db', 'f5cf10f131b8b7fcc12cde3f9c340ce99ed0043a26fce70206703eb8800e2ff9', 'f9f06f707fa7a6b6866839ee0e77a76f8429c270d0c030243860c7fabe3f96c5'))) or (saved.owner_id is not null and saved.reference_consent_at is null) then
      raise exception 'Para habilitar la referencia verifica revisión, coordenadas, altitud, consentimiento si corresponde y fecha cuando no provenga de una fuente oficial sin propietario' using errcode='22023';
    end if;
    update public.soil_analyses set reference_authorized_at=now(),reference_authorized_by=auth.uid(),retired_at=null,
      review_notes=p_notes where id=p_id returning * into saved;
  elsif p_action='retire' then
    update public.soil_analyses set retired_at=now(),review_notes=p_notes where id=p_id returning * into saved;
  else raise exception 'Acción de revisión inválida' using errcode='22023';
  end if;
  return saved;
end $$;
