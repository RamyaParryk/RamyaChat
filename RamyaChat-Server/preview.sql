BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, pg_catalog;
LOCK TABLE users, rooms, messages, calls IN SHARE ROW EXCLUSIVE MODE;

-- Infer the original orientation from BOTH senders and the full legacy key.
WITH names AS (
 SELECT user_id, CASE WHEN deleted_at IS NOT NULL
   THEN regexp_replace(username,'^deleted_(.+)_[0-9]+$','\1') ELSE username END AS original
 FROM users
), senders AS (
 SELECT room_id, min(sender_id) lo, max(sender_id) hi FROM messages
 GROUP BY room_id HAVING count(DISTINCT sender_id)=2 AND count(*)=count(sender_id)
), pairs AS (
 SELECT s.room_id, a.user_id first_id,b.user_id second_id
 FROM senders s JOIN names a ON a.user_id IN (s.lo,s.hi)
 JOIN names b ON b.user_id IN (s.lo,s.hi) AND b.user_id<>a.user_id
 WHERE s.room_id=a.original||'_'||b.original
)
UPDATE rooms r SET user_id_1=p.id1,user_id_2=p.id2
FROM (SELECT room_id,min(first_id) id1,min(second_id) id2 FROM pairs
 GROUP BY room_id HAVING count(*)=1) p
WHERE p.room_id=r.room_id AND r.user_id_1 IS NULL AND r.user_id_2 IS NULL;

DO $$
BEGIN
 IF EXISTS (SELECT FROM rooms WHERE user_id_1 IS NULL OR user_id_2 IS NULL OR user_id_1=user_id_2)
 THEN RAISE EXCEPTION 'Unresolved room membership. Review senders and old room keys.'; END IF;
 IF EXISTS (SELECT FROM messages m LEFT JOIN rooms r USING(room_id)
   WHERE r.room_id IS NULL OR m.sender_id IS NULL OR m.sender_id NOT IN (r.user_id_1,r.user_id_2))
 THEN RAISE EXCEPTION 'Inconsistent message sender'; END IF;
 IF EXISTS (SELECT FROM calls c LEFT JOIN rooms r USING(room_id)
   LEFT JOIN users a ON a.user_id=r.user_id_1 LEFT JOIN users b ON b.user_id=r.user_id_2
   WHERE r.room_id IS NULL OR (r.deleted_at IS NULL AND
   (c.caller_id,c.receiver_id) NOT IN ((a.username,b.username),(b.username,a.username))))
 THEN RAISE EXCEPTION 'Inconsistent call history'; END IF;
END $$;

ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid text;
CREATE UNIQUE INDEX IF NOT EXISTS ramya_uid ON users(firebase_uid);
CREATE TABLE IF NOT EXISTS account_deletions (
 uid text PRIMARY KEY, username text UNIQUE NOT NULL, requested_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ramya_pair ON rooms
 (least(user_id_1,user_id_2),greatest(user_id_1,user_id_2)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ramya_left ON rooms(user_id_1) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ramya_right ON rooms(user_id_2) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ramya_history ON messages(room_id,timestamp DESC,message_id DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ramya_out ON calls(caller_id,created_at DESC);
CREATE INDEX IF NOT EXISTS ramya_in ON calls(receiver_id,created_at DESC);

CREATE OR REPLACE VIEW ramya_members AS
 SELECT r.room_id,a.user_id actor_id,b.user_id peer_id,a.username actor_name,
 b.username peer_name,b.display_name peer_display,b.avatar_url peer_avatar,p.cleared_at
 FROM rooms r CROSS JOIN LATERAL (VALUES
 (r.user_id_1,r.user_id_2,r.user1_cleared_at),
 (r.user_id_2,r.user_id_1,r.user2_cleared_at)) p(me,other,cleared_at)
 JOIN users a ON a.user_id=p.me JOIN users b ON b.user_id=p.other
 WHERE r.deleted_at IS NULL AND a.is_active AND b.is_active
 AND a.deleted_at IS NULL AND b.deleted_at IS NULL;

CREATE OR REPLACE VIEW ramya_visible AS
 SELECT m.*,r.actor_id,r.peer_id,r.peer_name,r.peer_display,r.peer_avatar
 FROM messages m JOIN ramya_members r USING(room_id)
 WHERE m.sender_id IN (r.actor_id,r.peer_id) AND m.deleted_at IS NULL
 AND (r.cleared_at IS NULL OR m.timestamp>r.cleared_at);

CREATE OR REPLACE FUNCTION ramya_peer(room_key text, actor text)
RETURNS text LANGUAGE sql STABLE STRICT AS $$
 SELECT peer_name FROM public.ramya_members WHERE room_id=room_key AND actor_name=actor
$$;

SELECT r.room_id,user_id_1,user_id_2,r.deleted_at IS NOT NULL AS hidden,
 count(v.message_id) FILTER(WHERE actor_id=user_id_1) visible_1,
 count(v.message_id) FILTER(WHERE actor_id=user_id_2) visible_2
 FROM rooms r LEFT JOIN ramya_visible v USING(room_id)
 GROUP BY r.room_id,user_id_1,user_id_2,r.deleted_at ORDER BY r.room_id;
SELECT (SELECT count(*) FROM messages) messages,(SELECT count(*) FROM calls) calls;
ROLLBACK;
