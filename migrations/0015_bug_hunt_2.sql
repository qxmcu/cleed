-- Bug hunt 14 Dec 2026, batch 2.
-- Under-18 accounts by birth month, for the daily move to 18+ after a birthday.
CREATE INDEX users_teen_birth ON users (birth_ym) WHERE age_band = '14-17';
