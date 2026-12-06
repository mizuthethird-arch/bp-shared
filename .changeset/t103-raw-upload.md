---
"@barpraza/contracts": patch
---

catalog.yaml: the dish photo is sent as the raw image (image/jpeg, image/png or image/webp, at most 1 MB), not as base64 JSON, so it passes the 100 kB JSON limit. Adds the 413 payload_too_large response.
