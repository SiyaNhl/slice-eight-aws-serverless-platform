# Slice Eight Pizzeria

**Serverless pizza ordering and live tracking | AWS · Python · JavaScript**

A five-student Group 08 Cloud Computing Practice project at Asia University, Taiwan. The original V13 application was deployed and tested in an AWS Academy course lab. This portfolio edition preserves its source and provides an independent browser-only demonstration.

![Architecture](frontend/architecture.svg)

## 🎥 Project Demonstration

Watch the full technical walkthrough of Slice Eight, including live AWS transactions, pizza customization, backend integration, kitchen management and real-time order tracking.

[![Slice Eight Project Demonstration](https://img.youtube.com/vi/G3ihf8RRj78/0.jpg)](https://youtu.be/G3ihf8RRj78)

▶️ [Watch the full demonstration on YouTube](https://youtu.be/G3ihf8RRj78)

🌐 [Try the interactive website](https://siyanhl.github.io/slice-eight-aws-serverless-platform/)


No AWS account, credentials or payment details needed. From the repository root:

```sh
python -m http.server 8000 --directory frontend
```

Open http://localhost:8000/ in your browser. Browse eight pizzas, customize a pizza, apply `SLICE8` or `XMAS`, add to cart, place a **simulated** order and watch the four stages progress in about 21 seconds. The receipt and history remain in your browser. Use the Project page to run file and pricing checks. Toggle Holiday for seasonal animations.

The default `frontend/config.js` has an empty API base. No AWS requests are made in this mode. To enable real cloud-demo mode, deploy your own backend using the [deployment guide](docs/deployment-guide.md). Do not point a public demo at an old student lab.

## Original AWS implementation

| Service | Responsibility |
|---|---|
| S3 | Static website hosting |
| API Gateway REST | Health, menu, checkout, order status |
| Lambda (Python 3.12) | Server-side pricing, validation and idempotency |
| DynamoDB | Menu and demo order storage |
| IAM | Execution and invocation permissions |
| CloudWatch | Logs and execution metrics |

The original cloud checkout used a UUID v4 idempotency key and conditional writes. Tracking polled every ten seconds while a receipt was open. Kitchen updates were initially made in the authenticated AWS console and later through the V14.4 private Python desktop dashboard. No real payments or food orders were involved.

## Kitchen dashboard

Run `python kitchen/dashboard.py --demo` to explore the offline sample board (read-only). For live classroom data, use your own authorized AWS CLI session in us-east-1 and run `python kitchen/dashboard.py` or `python kitchen/dashboard.py --enable-writes`. No credentials are included. The GUI requires Tkinter. The interactive terminal `kitchen.py` is intended for CloudShell/Linux, not Windows. GitHub Pages hosts only the storefront, not this desktop app.

## Measured results — original deployment

| Lighthouse desktop metric | V12 | V13 |
|---|---:|---:|
| Performance | 72 | 99 |
| Accessibility | 100 | 100 |
| Best Practices | 78 | 78 |
| SEO | 100 | 100 |
| First Contentful Paint | 1.2 s | 0.5 s |
| Largest Contentful Paint | 1.2 s | 0.8 s |
| Total Blocking Time | 0 ms | 70 ms |
| Cumulative Layout Shift | 0.524 | 0.000 |
| Speed Index | 1.5 s | 0.9 s |

Team thumbnail assets shrank from 350.5 KiB to 15.5 KiB (95.6%). The original V13 deployment initialized the festive theme early, inlined homepage CSS and used a 24-hour image cache. These are observed lab results, not a benchmark of this sanitized edition. Browser conditions were not confirmed identical; a controlled repeated test is outstanding.

## Repository map

- `frontend/` — V13 website adapted for an independent portfolio demo
- `kitchen/` — V14.4 private graphical kitchen board and offline sample mode
- `backend/` — actual deployed Lambda source, with environment-based configuration
- `infrastructure/` — API contract, table creation examples and scoped IAM example
- `data/` — eight public menu records and seed script
- `docs/` — deployment, performance and publication notes
- `tests/` — catalog checks

## Limitations and credit

This is an academic prototype, not a production restaurant. CloudFront creation and Cognito creation were denied in the course lab. WAF and HTTPS frontend hosting were not implemented in that environment. CORS is not authentication. Staged recovery was demonstrated after a lab reset, including database import, IAM restoration, Lambda, API and website reconnection; this public edition has not been redeployed. The demo has no server-side validation when run locally; cloud mode retains the Python validation. See [publication notes](docs/publication.md).

Group 08, Asia University — collaborative student project. Individual contributions and permission to publish must be agreed by the team. No open-source license is granted by this package; confirm rights before making the repository public.

