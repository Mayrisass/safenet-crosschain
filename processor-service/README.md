# processor-service


## About
`processor-service` is middleware service built with NestJS using TypeScript. 

(TO COMPLETE)

## Getting Started

### Requirements

- Node.js 18+
- NPM
- Docker

### Installing

```shell
npm install
cp .env.sample.yaml .env.yaml
```

### Running the app

```shell
docker compose -f docker-compose.yml up --build --force-recreate -d processor-db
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