-- Language of a voice call: the visitor's UI language when the call started. Instructions, tool results and speech
-- of every later request of the call use it.
alter table voice_sessions add column locale text not null default 'cs' check (locale in ('cs', 'en'));
