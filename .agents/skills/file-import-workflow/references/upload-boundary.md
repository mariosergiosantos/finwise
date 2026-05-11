# Upload Boundary

Checklist:

- Protected upload routes use `verifyJWT`.
- Route-level rate limit exists for expensive upload endpoints.
- Multipart size limits are enforced.
- Unsupported or missing files return clear client errors.
- Logs include filename only when safe and never include file contents.
- MIME type and filename are treated as hints, not trusted proof.
