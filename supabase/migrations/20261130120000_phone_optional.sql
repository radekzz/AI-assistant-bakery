-- Makes reservations.customer_phone nullable: online reservations require an e-mail instead
-- (enforced in the app). Voice reservations still always store a phone number.
alter table reservations alter column customer_phone drop not null;
