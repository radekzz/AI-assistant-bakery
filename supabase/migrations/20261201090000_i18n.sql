-- UI and content languages (Czech default, English). Adds:
--   * products.translations: per-locale overrides of name, description and ingredients, e.g.
--     {"en": {"name": "...", "description": "...", "ingredients": "..."}}; a missing field falls back to the Czech
--     column. Size-limited so the free database tier stays small.
--   * reservations.locale: language the customer used, so the confirmation e-mail goes out in that language.
--   * voice_settings.greeting_en: the receptionist's English greeting (greeting stays the Czech one).
--   * English texts for the demo products (no-op where the rows do not exist).
alter table products
  add column translations jsonb not null default '{}'::jsonb
  check (jsonb_typeof(translations) = 'object' and length(translations::text) <= 4000);

alter table reservations
  add column locale text not null default 'cs' check (locale in ('cs', 'en'));

alter table voice_settings
  add column greeting_en text not null default 'Hello, this is Pekárna U Kvásku bakery. I am an AI assistant and I will be happy to help you reserve bread and pastries. How can I help?' check (length(greeting_en) between 1 and 300);

update products set translations = '{"en": {"name": "Sourdough bread", "description": "Wheat and rye bread on our own sourdough, baked on stone. 1 kg.", "ingredients": "wheat flour, rye flour, water, rye sourdough, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000001';
update products set translations = '{"en": {"name": "Rye bread", "description": "Dark rye bread with caraway. 800 g.", "ingredients": "rye flour, wheat flour, water, rye sourdough, salt, caraway"}}'::jsonb where id = '00000000-0000-4000-8000-000000000002';
update products set translations = '{"en": {"name": "Bread roll", "description": "Classic Czech soft roll (rohlík). 43 g.", "ingredients": "wheat flour, water, rapeseed oil, yeast, salt, sugar"}}'::jsonb where id = '00000000-0000-4000-8000-000000000003';
update products set translations = '{"en": {"name": "Braided bun", "description": "Braided bun topped with poppy seeds (houska). 60 g.", "ingredients": "wheat flour, water, yeast, rapeseed oil, salt, poppy seeds"}}'::jsonb where id = '00000000-0000-4000-8000-000000000004';
update products set translations = '{"en": {"name": "Butter croissant", "description": "Croissant made of laminated butter dough. 70 g.", "ingredients": "wheat flour, butter, milk, sugar, eggs, yeast, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000005';
update products set translations = '{"en": {"name": "Baguette", "description": "French baguette with a crispy crust. 250 g.", "ingredients": "wheat flour, water, sourdough, yeast, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000006';
update products set translations = '{"en": {"name": "Poppy seed pastry", "description": "Yeast pastry with poppy seed filling. 90 g.", "ingredients": "wheat flour, poppy seeds, milk, sugar, butter, eggs, yeast"}}'::jsonb where id = '00000000-0000-4000-8000-000000000007';
update products set translations = '{"en": {"name": "Curd cheese pastry", "description": "Yeast pastry with curd cheese and raisins. 90 g.", "ingredients": "wheat flour, curd cheese, milk, sugar, butter, eggs, raisins, yeast"}}'::jsonb where id = '00000000-0000-4000-8000-000000000008';
