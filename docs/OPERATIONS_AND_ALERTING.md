# FLOW operations and alerting

13 December 2026 | Staging design and local evidence

## Responsibilities and limits

Run one monitor for the staging web process. The monitor calls the private web service independently of the worker. It can detect a worker or web outage while its host and network are available. An independent external uptime check on HTTPS liveness and readiness, plus a missing-log alert for operations.sample, are required to detect total host or monitor loss. Assign a primary operator and a backup before enabling real delivery.

The monitor uses a separate `FLOW_MONITOR_SECRET` of at least 32 characters, never the worker credential. Only web and monitor receive it. Only monitor receives `FLOW_ALERT_WEBHOOK_URL`, an approved HTTPS endpoint accepting JSON POST and returning 2xx. Restrict outbound access and store the entire receiver URL privately. Reject redirects. The worker secret cannot read the aggregate endpoint. Staging nginx denies external /api/jobs/ traffic. Keep port 3000 private.

## Signals and decisions

`scripts/operations.mjs` samples at startup and waits 30 seconds after each cycle. Probe deadline 8 seconds, receiver deadline 5 seconds. Every cycle emits a JSON operations.sample. True means an unhealthy signal, false means clear, null means unknown. An active alert clears on a healthy observation. A missing component observation does not clear its incident.

| Component | Firing rule | First response |
|---|---|---|
| application | One failed /api/health/live or recent Next request exception or 5xx through the shared fail helper | Check the release, process health and aggregate 5xx logs. Revert only to a compatible version. |
| telemetry | Two missing or invalid readiness or private snapshots | Verify monitor key, internal route, connection and response shape. |
| readiness | Two readiness samples reporting false | Inspect individual checks. Configuration alone cannot certify provider delivery. |
| database | Two failed readiness database checks or failed operational queries | Verify PostgreSQL service, pool saturation and migration status. Freeze financial writes during suspected inconsistency. |
| worker | Two missing or stale heartbeat observations | Inspect worker.tick_failed, scheduler and Redis. Check for a long running batch before replacement. |
| email | One observed send failure or nonzero FAILED or DEAD email queue count | Check sender approval and queue states. Confirm provider outcome before replay. Acceptance does not prove inbox delivery. |
| storage | Two failed signed reads of the private marker or recent instrumented transfer failure | Check marker contents, bucket access, clock and provider status. A missing individual attachment is handled by its normal 404 path. |
| jobs | One FAILED or DEAD job, or increase in the total | Inspect aggregate type and status, then use authorized restricted records for review. Do not bulk retry. |
| backlog | Two samples with queued or retrying work more than ten minutes past its due time | Check worker rate, dependency latency and lease state. |

The web process remembers recent application, storage and mail exceptions for five minutes. Those counters and alert deduplication state reset on process restart. Persisted queue counts survive. Historical terminal rows remain visible and can keep alerts active. Do not remove historical records to clear a notification. Assign follow-up and use the receiver's acknowledgement features. The current monitor has no durable acknowledgement store. Changes that leave the same total count can wait for a reminder.

Firing and resolved events are batched by component. Continued failures remind every 15 minutes. If delivery fails, alert.delivery_failed appears locally and the monitor retries on its next cycle. Retry state is in memory. A receiver response of 2xx records alert.accepted. Require a human acknowledgement exercise to confirm actual routing. Never depend on FLOW's own email queue to report its failure.

## Safe visibility

The authenticated `GET /api/jobs/operations` returns aggregate database, application, storage and mail state, failed email count, overdue count and job groups by type and status. It returns no user, organization, job, file or financial identifiers. For a private on-host check after loading the staging environment use

```sh
docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml logs --tail 20 monitor
docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml exec -T monitor node scripts/check-operations.mjs
```

Restrict log access and retention. Collect worker.batch, worker.tick_failed, job.failed, operation.failed, operations.sample, alert.accepted, alert.delivery_failed and monitor.stopped. The staging access log emits status, elapsed seconds and HTTP method. Never forward raw exceptions, request bodies, headers, user addresses, signed URLs or queue payloads. Filter platform and third-party logs independently. If no sample arrives for two minutes, investigate monitor availability from outside the host.

## Proposed initial service objectives

All targets below are proposals pending owner approval. Use a rolling 30-day window. Include planned downtime in availability. Treat missing observations as unavailable and report coverage separately. For empty event populations report insufficient data. Review trends weekly and incidents immediately.

| Service | Indicator and denominator | Proposed objective | Collection boundary |
|---|---|---|---|
| Web availability | Successful external HTTPS liveness and ready probes within 5 s divided by expected one-minute checks | At least 99.5% | External probe required |
| API latency | P95 and P99 elapsed time of authenticated interactive API responses, excluding streams and file transfers | P95 at most 750 ms and P99 at most 2 s | Add normalized endpoint classification at the collector without storing request paths. Current ingress timings mix traffic. |
| Background jobs | Unique due ordinary jobs succeeding within 5 minutes of initial eligibility divided by eligible jobs, excluding intentional cancellations | At least 99% | Preserve first eligibility in collector events before retry changes availableAt. Track large exports separately. |
| Email delivery | Confirmed provider deliveries within 15 minutes divided by eligible unique transactional emails. Include bounces and unrecovered failures. | At least 98% | Provider delivery events required. Queue success only indicates acceptance. |
| Database availability | Successful database checks within the probe deadline divided by scheduled observations | At least 99.9% | Aggregate observations and corroborate with independent PostgreSQL monitoring. |

The earlier localhost profile sample measured P95 51.6 ms and P99 143.5 ms for 100 requests. This single endpoint sample does not establish compliance. No hosted service objective has been measured. Record the first baseline after staging traffic is representative.

Follow `docs/incident-response.md` for evidence retention, ownership, notification and postmortems.
