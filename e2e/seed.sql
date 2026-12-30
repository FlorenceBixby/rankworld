-- Local test database only. Never run this against a remote one.
--
-- Two things a visitor can't set up in a test run. Applied to the local database after the migrations.

-- A visit that has ended, with two picks on "Best Animated Movies of All Time".
INSERT INTO sessions (token, created_at, expires_at) VALUES ('a-visit-that-has-ended', 1, 2);
INSERT INTO votes (bracket_id, session, side, round, match_idx, winner_id, created_at)
SELECT id, 'a-visit-that-has-ended', 'left', 0, 0, json_extract(data, '$.left[0][0].bottom.id'), 1 FROM brackets WHERE id = '5llvIfiKzIuu'
UNION ALL
SELECT id, 'a-visit-that-has-ended', 'left', 0, 1, json_extract(data, '$.left[0][1].top.id'), 1 FROM brackets WHERE id = '5llvIfiKzIuu';

-- A bracket that is off the list. Its address has a dash in its last part, and one name has signs that mean something in HTML.
INSERT INTO brackets (id, owner_session, title, category, size, data, is_public, share_token, created_at, updated_at)
SELECT 'QuietSnacks1', 'someone', 'Quiet snacks', category, size, json_set(data, '$.id', 'QuietSnacks1', '$.title', 'Quiet snacks', '$.left[0][0].top.name', 'Chips & "dip" </script>'), 0, 'quiet-tk_1', 1, 1
FROM brackets WHERE id = '5llvIfiKzIuu';
