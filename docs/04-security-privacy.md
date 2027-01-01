# 4. Security and Privacy

| Risk | Today | Action |
|---|---|---|
| Answer labels shaping evidence | Present | C01 |
| Wrong accusation from uploads | Present | C02 |
| One visitor changes what others see | Shared state, no login | C08; do not host with real data |
| Large or malformed requests | No limit or validation | C05, C08 |
| Open CORS | `*` | C14 |
| Vulnerable dev tools | 6 npm findings | C09 |
| Personal data | Demo data is synthetic | Never commit or upload real bank data |

Rules: a human makes every freeze decision; every verdict shows its reasons and missing data; VPN or device sharing alone is never proof; logs carry no account data.

Before any real use (outside this prototype): authentication and roles, encryption, tamper-evident audit storage, retention policy, legal review, and model validation on real data.
