-- Poke reaches everything Mouse can do (Brandon, 15 Dec 2026: "expose
-- everything to Poke. Enough partial access."). The `send` scope lets a
-- client's outward changes (email, a vendor's copy of a PO, a customer's
-- Shopify order, refunds, permanent deletes) apply at once, and only when the
-- write names who on the team approved it and their words. A per-client
-- permission the Connector page can switch off again; no schema change.
UPDATE "ApiClient" SET "scopes" = array_append("scopes", 'send')
WHERE "id" = 'poke' AND NOT ('send' = ANY("scopes"));
