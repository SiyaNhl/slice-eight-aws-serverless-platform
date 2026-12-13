# Performance and reliability evidence

Original AWS Academy V12/V13 Lighthouse desktop results are listed in the README. V12 clean baseline had extensions disabled; V13 observed score 99, with browser equivalence not confirmed. Repeat at least three runs with identical device settings and record median scores before claiming reproducible improvements.

Original V12 CloudWatch Logs Insights sample: six REPORT entries, mean execution 171.9 ms, min 23.89 ms, max/P95 323.87 ms. This small sample is Lambda execution time, not end-to-end network latency. A separate cold start report showed initialization 521.21 ms. The V13 test order totaled NT$1,295 and reached READY after all four stages; an invalid status with a space caused a temporary tracking error, corrected with QUALITY_CHECK. No order identifiers or raw logs are included.

```sql
filter @type = "REPORT"
| stats count(*) as Invocations, avg(@duration) as MeanMs,
  min(@duration) as MinMs, max(@duration) as MaxMs,
  pct(@duration, 95) as P95Ms
```

Six pillars: operational excellence (logs and checks), security (IAM and validation, with authentication/HTTPS gaps), reliability (idempotent writes and backups, restore untested), performance efficiency (measured layout and image optimization), cost optimization (serverless and caching, no verified cost savings), sustainability (no always-on application servers, no measured carbon reduction).
