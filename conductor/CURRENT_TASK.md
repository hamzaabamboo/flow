# HamFlow reliability repair

## Scope and authorization
- Inspect VM memory and HamFlow runtime; restart HamFlow only; prepare local repository fixes.
- No deployment, push, VM resizing, unrelated service changes, or production task mutations.
- Global agent configuration is outside this repair.

## Evidence
- Origin HTTP previously timed out with zero bytes; restart restored HTTP 302 in 317 ms.
- Hermes authenticated intake succeeded with 32 active tasks and 6 calendar events.
- VM has 2 GiB RAM, 25 running containers, approximately 4.8 GiB occupied swap and active paging stalls.
- HamFlow main thread consumed its 0.30-core quota while requests queued; precise code trigger remains unknown.
- Running image predates current work and lacks an application revision label.

## Work
- Separate fresh checkout: /Users/hamp/flow-repair.
- Implemented bounded external calendar fetching/cache/expansion, health endpoint and image healthcheck, reproducible image provenance and SHA deployment tag selection.
- Fixed unhandled-rejection recursion in src/server/index.ts: awaiting the rejected promise rejected the handler itself before shutdown. Exact-handler isolated Bun probe changed from 1000 events/0 shutdowns to 1 event/1 shutdown.
- Existing route tests mock calendar parsing; direct local runtime probes are required for parser changes.
- Skill coverage: diagnosing-bugs SKILL.md 1–138 EOF; surgical-patch SKILL.md 1–16 EOF. No required linked execution references.
- Canonical runtime HTTP probe reproduced failure before restart and succeeded afterward. Production trigger cannot safely be replayed on the shared VM.

## Verification
- Existing calendar route tests: 19/19 pass under bundled Node with one worker. Bun-driven Vitest had mock incompatibilities and is not passing evidence.
- Real local HTTP/parser probes passed: normal recurring events, concurrent request sharing, oversized rejection, eight-entry cache eviction, recurrence limits, stalled-body abort after 5021 ms.
- Actual app health handler returned HTTP 200 with revision metadata.
- Frontend SSR build and compiled server build passed. Scoped ESLint passed.
- TypeScript baseline/current both contain the same one boards.ts diagnostic; zero added errors.
- YAML parsing, diff whitespace check and added-line secret scan passed.
- Authenticated production intake recheck: 32 tasks/6 events in 2.24 seconds.
- Docker image build and deployment are unverified; no deployment authorized. Healthcheck reports liveness, not DB readiness, and does not itself restart unhealthy containers.
- Calendar limits do not impose a hard wall-clock budget on synchronous recurrence scanning. VM memory pressure and exact deployed code trigger remain unresolved.

## Next action
- Preserve verified local repair on fix/hamflow-resource-bounds. Deployment requires explicit authorization; no changes to other services or VM resources.
