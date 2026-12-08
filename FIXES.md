# StackPilot — fixes applied

Backend: added missing deps (multer, adm-zip); mounted all routes; added notifications + internal (worker archive) routes; trust proxy; constant-time initData check; suspended users blocked; admin ids promoted on login; plan limits enforced (bots, weblookup); project create lock; GitHub-style zip root stripped; detect no longer wipes settings; empty-path delete refused; SSRF ranges widened; DNS AAAA check; lifecycle no longer fakes "running"; notification markRead no longer rewrites the list.

Worker: fails closed without WORKER_SECRET; spawn 'error' handled; restart race fixed; logs survive exit; env scrubbed (no worker secrets, no PATH/NODE_OPTIONS override); command allow-list; installs deps (rebuild / first run); pulls files from backend over HTTP (separate Render disks).

Frontend: upload honors VITE_API_URL; Telegram BackButton handler no longer stacks; /hosting/:id and /notifications routed; vitest installed.

Render: set on BOTH services the same WORKER_SECRET; set WORKER_URL on backend; set BACKEND_URL on worker.

Not fixed: DNS-rebinding window in the SSRF guard (needs pinned-IP fetch); worker is still not a real sandbox (one tenant per worker); admin announcements read-modify-write; Hosting/Tools pages are still UI stubs; no ssl-info endpoint (tool removed from registry).
