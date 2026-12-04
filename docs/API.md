# API reference

Base URL (self-hosted): `http://127.0.0.1:8000`

Interactive OpenAPI docs: `/docs` · schema: `/openapi.json`

All responses are JSON unless noted. If `APP_TOKEN` is set, add `Authorization: Bearer <token>` to every route except `/api/health`. SSE clients may use `?token=`.

## System

### `GET /api/health`

```json
{
  "status": "ok",
  "version": "1.0.0",
  "modules": ["domain", "email", "ip", "image", "metadata", "phone", "username"],
  "module_count": 7,
  "kill_engaged": false,
  "active_modules": 0,
  "stub_mode": false
}
```

### `GET /`

Service identity and links.

## Modules

### `GET /api/modules`

Returns the module catalog plus runtime rate-limit and kill-switch state.

### `POST /api/modules/{key}/toggle`

```json
{ "enabled": false }
```

Enables or disables a module for subsequent searches.

## Search

### `GET /api/search`

Server-Sent Events stream. Query parameters:

| Name | Meaning |
|---|---|
| `value` | Selector value |
| `type` | Optional selector type override |
| `modules` | Comma-separated module keys |
| `token` | Only when the backend uses `APP_TOKEN` |

Events include per-module start, finding, module completion and a final summary. Partial results remain valid when a module times out.

## Cases

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/cases?archived=false` | List cases |
| `POST` | `/api/cases` | Create a case |
| `GET` | `/api/cases/{id}` | Case with findings |
| `PATCH` | `/api/cases/{id}` | Update title/notes/archive |
| `DELETE` | `/api/cases/{id}` | Delete a case |
| `PATCH` | `/api/cases/{id}/notes` | Update analyst notes |
| `PATCH` | `/api/cases/{id}/findings/{fid}` | Star, tag or annotate a finding |
| `DELETE` | `/api/cases/{id}/findings/{fid}` | Remove a finding |
| `POST` | `/api/cases/{id}/findings` | Add findings to a case |

### Exports

| Path | Media type |
|---|---|
| `/api/cases/{id}/export.json` | `application/json` |
| `/api/cases/{id}/export.csv` | `text/csv` |
| `/api/cases/{id}/export.html` | `text/html` (print → PDF) |

Exports include the query, timestamp, module list, notes, source URLs, fetch times, confidence and a methodology footer.

## Settings

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/settings` | Current settings |
| `PATCH` | `/api/settings` | Update mutable settings |
| `POST` | `/api/settings/cache/clear` | Clear all or `?module=<key>` |
| `GET` | `/api/settings/cache/stats` | Cache entry count and size |

Mutable settings include proxy, user agent, timeouts, concurrency, rate limits, cache TTL, stub mode and export defaults.

## Raw responses

`GET /api/raw/{raw_ref}` returns a stored raw response, truncated to 64 KB per fetch. Treat raw content as untrusted data.

## Image

`POST /api/image` accepts an image upload and returns hashes, dimensions and EXIF/GPS metadata. The static build performs the same analysis locally in the browser.

## Errors

| Status | Meaning |
|---|---|
| `400` | Invalid selector or parameters |
| `401` | Missing/invalid `APP_TOKEN` |
| `404` | Case, module or raw reference not found |
| `422` | Validation error |
| `429` | Upstream rate limit or local token bucket |
| `500` | Unhandled server error |

Module-level failures are reported inside the result rather than as a global 500 whenever possible.
