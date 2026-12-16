-- After v1: when each friend request was sent, for FriendRequestService.DAILY_SENDS. The limit
-- counted friend_requests rows of the last day, but cancelling or accepting a request deletes its
-- row, so sending and cancelling over and over got round it. A row here stays when the request
-- goes, and rows older than a day are pruned as the player sends more.
--
-- Rollout: the previous API never reads or writes this table. Sends start being counted here once
-- the new revision serves them, so each player's first day after the rollout counts from zero.
-- The previous revision deleting an account ignores this table, which the cascade covers.
CREATE TABLE friend_request_sends (
    sender_id BIGINT      NOT NULL,
    sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT friend_request_sends_sender_fkey FOREIGN KEY (sender_id) REFERENCES players (id) ON DELETE CASCADE
);

-- Counting a player's sends of the last day.
CREATE INDEX friend_request_sends_sender_idx ON friend_request_sends (sender_id, sent_at);
