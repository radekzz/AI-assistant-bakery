-- Adds reservations.customer_email (format-checked) for the confirmation message with the
-- reservation code and manage link, and confirmation_email_sent_at, set once the confirmation was
-- handed to the mail server (prevents duplicates on event replay).
-- Notes: the e-mail is optional at the database level; the app requires it for online reservations,
-- it stays optional for staff-entered and voice reservations.
alter table reservations
  add column customer_email text check (
    customer_email is null or (length(customer_email) <= 254 and customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  ),
  add column confirmation_email_sent_at timestamptz;
