# validator-service

## About

The primary role of a validator is to listen for settlement initiation events and verify their correctness to decide whether to challenge them or not.
When a validator detects a settlement-initiated event on the Debit chain, it must fetch the corresponding attestation on the Spend chain and verify the settlement against both the attestation and any guarantees the user has installed.

## Getting Started

### Requirements

- Node.js 22+
- NPM
- Docker

### Installing

```shell
npm install
cp .env.sample.yaml .env.yaml
```

### Running the app

```shell
docker compose -f docker-compose.yml up --build --force-recreate -d validator-db
npm run start:dev
```

### Tests

```shell
npm run test
npm run test:e2e
npm run test:cov
```

## Project structure and dependencies

- [NestJS](https://nestjs.com/)
- Logs: [pino](https://getpino.io/#/)
- Database supported: PostgreSQL
- ORM: [TypeORM](https://typeorm.io/)
