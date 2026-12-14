-- The founder is @qxmcu (confirmed by john in chat, 14 Dec 2026). 0018 picked the earliest admin
-- account; this makes sure the flag sits on @qxmcu. It changes nothing when @qxmcu already is the
-- founder, or when @qxmcu isn't an admin account (then the earlier pick stays).
DROP TRIGGER users_founder_flag_fixed;

UPDATE users SET is_founder = 0
 WHERE is_founder = 1 AND handle != 'qxmcu'
   AND EXISTS (SELECT 1 FROM users WHERE handle = 'qxmcu' AND role = 'admin');
UPDATE users SET is_founder = 1 WHERE handle = 'qxmcu' AND role = 'admin';

CREATE TRIGGER users_founder_flag_fixed BEFORE UPDATE OF is_founder ON users
	WHEN OLD.is_founder = 1 AND NEW.is_founder = 0
BEGIN
	SELECT RAISE(ABORT, 'founder_protected');
END;
