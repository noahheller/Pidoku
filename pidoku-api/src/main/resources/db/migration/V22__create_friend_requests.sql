-- After v1: friend requests. A friendship now starts with a request the other player accepts,
-- sent by friend code, from a leaderboard name, or from "people you may know". Sending and
-- accepting need a Google sign-in (FriendRequestService). friendships (V6) still holds accepted
-- friendships, two rows each, and the ones made before requests existed are kept.
--
-- One row per direction of a pair. A request is pending while declined_at is null. Accepting
-- deletes the row and inserts the friendship; cancelling deletes it. A declined row stays for a
-- cooldown, so the sender can't ask again straight away, and the next request replaces it.
--
-- Rollout: the previous API never reads this table. While traffic moves to the new revision, an
-- account deleted by the old one could still have rows here and fail on the foreign keys (as for
-- V15); the player can delete again once the new revision serves them.
CREATE TABLE friend_requests (
    sender_id    BIGINT      NOT NULL,
    recipient_id BIGINT      NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    declined_at  TIMESTAMPTZ,

    CONSTRAINT friend_requests_pkey PRIMARY KEY (sender_id, recipient_id),
    CONSTRAINT friend_requests_sender_fkey FOREIGN KEY (sender_id) REFERENCES players (id),
    CONSTRAINT friend_requests_recipient_fkey FOREIGN KEY (recipient_id) REFERENCES players (id),
    CONSTRAINT friend_requests_not_self_check CHECK (sender_id <> recipient_id)
);

-- A player's incoming requests, and deleting a player's. Outgoing ones use the primary key.
CREATE INDEX friend_requests_recipient_idx ON friend_requests (recipient_id);
