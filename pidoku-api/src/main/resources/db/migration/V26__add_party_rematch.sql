-- After v1: a rematch (PartyService.rematch). When a party has finished, its host can open a new
-- lobby with the same settings; rematch_id points the finished party at it, so the others still on
-- its results page are moved into the rematch (and anyone opening the results later can join it).
-- Null until the host asks for one. The API before this ignores the column.
ALTER TABLE parties
    ADD COLUMN rematch_id BIGINT,
    ADD CONSTRAINT parties_rematch_fkey FOREIGN KEY (rematch_id) REFERENCES parties (id) ON DELETE SET NULL;
