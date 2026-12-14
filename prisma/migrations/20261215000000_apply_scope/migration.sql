-- Poke's PO, stock and component changes apply at once (Brandon, 14 Dec 2026:
-- he gives Poke the facts or his approval in chat, so approving again in
-- Mouse was double work). A per-client permission, the `apply` scope, which
-- the Connector page can switch off again; no schema change.
UPDATE "ApiClient" SET "scopes" = array_append("scopes", 'apply')
WHERE "id" = 'poke' AND NOT ('apply' = ANY("scopes"));
