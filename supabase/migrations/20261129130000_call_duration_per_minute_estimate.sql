-- Renames voice_providers.estimated_max_call_micros (and its check) to estimated_per_minute_micros,
-- converts old values (per 180 s call) to per minute, and raises the default
-- voice_settings.max_call_seconds from 180 to 300 (5 minutes).
-- Why: a call now reserves estimated price per minute x max call minutes; the previous fixed
-- per-call estimate (sized for 180 s) could cut longer calls short once it was used up.
alter table voice_providers rename column estimated_max_call_micros to estimated_per_minute_micros;
alter table voice_providers rename constraint voice_providers_estimated_max_call_micros_check to voice_providers_estimated_per_minute_micros_check;
update voice_providers set estimated_per_minute_micros = ceil(estimated_per_minute_micros / 3.0);

alter table voice_settings alter column max_call_seconds set default 300;
update voice_settings set max_call_seconds = 300 where max_call_seconds = 180;
