# Muse API (retired)

The `/api/muse` endpoints and the `MUSE_API_KEY` they took were retired on
13 Dec 2026 (Brandon: "One database, one service layer, one scoped key per
client, no agent-specific side doors").

Research tasks now go through the same service layer as every other read and
write, under the client's own key. See **AGENT_ACCESS.md, section 10**:

| Old | Now |
|---|---|
| `GET /api/muse/tasks?status=open` | `GET /api/v1/research?status=open`, or MCP `list_research_tasks` |
| `GET /api/muse/tasks/{id}` | `GET /api/v1/research/{id}`, or MCP `get_research_task` |
| `GET /api/muse/tasks/{id}/files/{fileId}` | `GET /api/v1/research/{id}/files/{fileId}` |
| `POST /api/muse/tasks/{id}/questions` | `POST /api/v1/writes` with `ask_research_question`, or MCP `make_change` |
| `POST /api/muse/tasks/{id}/report` | `POST /api/v1/writes` with `post_research_report` (needs `expected_version`), or MCP `make_change` |
