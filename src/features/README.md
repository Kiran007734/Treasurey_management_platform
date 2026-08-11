# Feature modules

Each domain is intentionally shaped the same way:

```text
feature/
├── components/  UI specific to the domain
├── hooks/       client data and interaction hooks
├── schemas/     Zod input contracts
├── services/    business rules and orchestration
├── types/       domain types and API contracts
└── utils/       pure domain helpers
```

Keep route handlers thin. Services receive an authenticated `TenantContext`; repositories apply the organization scope again at the query boundary.
