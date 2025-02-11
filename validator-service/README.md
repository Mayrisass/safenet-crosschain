
# Safenet Validator Service

> :warning: **Active Development**  
> This codebase is actively under development. The documentation may not always be fully up to date.

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Development guide](#development-guide)
- [Installation guide](#installation-guide)

<a name="overview"/>

## Overview

The **Safenet Validator** is a specialized service integrating the **[Safenet Protocol](../contracts/README.md)** and designed to validate the correctness of settlements initiated by the **[Safenet Processor](../processor-service/README.md)**. This optimistic model ensures that settlements are valid unless challenged by a Validator within the **challenge period** providing speed in execution and strongsecurity in settlement. This service can be considerered permisionless so anybody can spin up a Validator for Safenet Protocol.

### Features

The Safenet Validator provides the following key functionalities:

- **Attestation Listening**: Validators can listen to the `SafenetAttestation` event emitted by the `SafenetEntryPoint` and maintain a list of attestation for each Safenet transaction fullfiled by the Processor and Liquidity Providers.
- **Settlement Listening**: Validators can listen to the `SettlementInitiated`, `SettlementChallenged`, `SettlementProven`, and `SettlementExecuted` events emitted by the `SafenetSettlementEngine` and maintain a list of settlements.
- **Challenge Trigger**: Validators can challenge any settlements initiated by the Processor and call `SafenetSettlementEngine.challenge(settlementHash)` if the settlement is invalid.
- **Challenge Finalization**: Validators can call `SafenetSettlementEngine.execute(settlementHash)` to finalize the settlement if the challenge is not proven invalid within the proof period.


<a name="architecture"/>

## Architecture

### Technologies

The Validator Service is developed in TypeScript and built using the following frameworks and libraries:

- **[NestJS Framework](https://docs.nestjs.com/)** – A progressive Node.js framework for building scalable server-side applications.

#### Database & ORM
- **[TypeORM](https://typeorm.io/)** – An Object-Relational Mapper (ORM) for TypeScript and JavaScript.

#### Async Tasks & Queue Management
- **[BullMQ](https://docs.bullmq.io/)** – A robust queue system for handling asynchronous jobs with Redis.

#### Ethereum Integration
- **[Viem](https://viem.sh/)** – A lightweight and modular Ethereum client for interacting with blockchain data.

#### Schema Validation
- **[Zod](https://zod.dev/)** – A TypeScript-first schema declaration and validation library.

#### Logging
- **[Pino](https://github.com/pinojs/pino)** – A high-performance logging library for Node.js.

#### Miscellaneous Utilities
- **[Lodash](https://lodash.com/)** – A utility library for JavaScript.
- **[Swagger](https://swagger.io/)** – API documentation and testing tools.

> _Note: Find more dependencies in the [package.json](./package.json) file._

#### Required 3rd-Party Services
- **[PostgreSQL](https://www.postgresql.org/)** – The relational database used by the service.
- **[Redis](https://redis.io/)** – In-memory data structure store used for caching and queue management.

### Shared Components

The Safenet monorepo includes a shared project, [`nestjs-shared`](../nestjs-shared/README.md), which is used by both the Processor and Validator services. It provides:

- **Ethereum utilities** – Common RPC handling, event listeners, ERC-20 interactions, and more.
- **Relayer** – A shared relayer service to relay transactions on-chain.
- **Queue management** – Registering queues and distributing asynchronous tasks.
- **Safe integration** – Interactions with Safe’s Transaction-Service, Protocol-Kit, API-Kit, and storage proof mechanisms.
- **Safenet core methods** – Common logic shared across Safenet services.
- **Data validation** – Reusable validation utilities.


### Database Schema

The Validator uses a PostgreSQL database to store all Safenet-related data.

<img src="./docs/database_schema.png" width="800">

### Components

Using NestJS framework, the Validator is composed of several modules that compose together to provide the Safenet services.

#### Major modules

#### `AttestationModule`

The `AttestationModule` is responsible for listening to the `SafenetAttestation` event emitted by the `SafenetEntryPoint` on all supported chains and maintaining a list of attestation for each Safenet transaction fullfiled by the Processor and Liquidity Providers so the Validator can validate a settlement against the attestation as soon as the settlement is initiated.

<img src="./docs/attestation_listening.png" width="600">


#### `SettlementModule`

The `SettlementModule` manage the lifecycle of a settlement from its initiation to its finalization, providing methods to validate a settlement and trigger a challenge if the settlement is invalid. This events-driven process is managed by `SettlementEventsListner` and `SettlementScheduler` classes to start the different steps of the settlement lifecycle.

**Validating settlements and triggering challenges**

After a successful settlement is initiated by the Processor, the Validator will validate the settlement against the attestation and onchain information and trigger a challenge if the settlement is considered invalid.

The Validation includes the following steps:
- Load the Debit by settlementHash
- Load the transaction by attestationHash
- Check the Safe to debit is the same as the Safe that spent
- Check the amount to debit is equal to the total amount spent
- Check the fee amount and beneficiary are correct (according to the configuration on the `SafenetProtocolGuarantees` contract living on HomeChain)

If one of these checks fails, the settlement is considered invalid and a challenge is triggered calling `SafenetSettlementEngine.challenge(settlementHash)` which requires a ETH collateral to mitigate spam risks. 

<img src="./docs/settlement_init_challenge.png" width="600">

The SettlementEngine emit a `SettlementChallenged` event which is used to track the challenge in the table `safenet_transaction_challenge` and mark the beginning of the proof period.

<img src="./docs/settlement_challenged.png" width="600">


**Option 1: Valid Challenge**

If the challenge is valid, the Processor cannot provide a valid proof to the `SafenetProtocolGuarantees` contract within the `proof_period` and therefor the challenge is valid and the settlement invalidated.

After the `proof_period` is over, the Validator can call `SafenetSettlementEngine.finishChallenge(settlementHash)` to finalize the settlement, which will transfer the ETH collateral to the Validator and trigger the `SettlementInvalidated` event.

This event mark the end of the settlement lifecycle for a valid challenge.

<img src="./docs/settlement_finish_challenge.png" width="800">

**Option 2: Invalid Challenge**

If the challenge can be proven invalid, the Processor will provide a valid proof and bridge the proof from the HomeChain to the DebitChain which will trigger the `SettlementProven` event. The Validator will update the challenge status to `INVALID` and the debit status to `PROVEN`.

<img src="./docs/settlement_proven.png" width="600">

After the proof is bridged, the Processor can call `SafenetSettlementEngine.execute(settlementHash)` to finalize the settlement, which will transfer the ETH collateral to the Processor and trigger the `SettlementExecuted` event that can be used to update the debit status to `EXECUTED` marking the end of the settlement lifecycle for an invalid challenge.

<img src="./docs/settlement_executed.png" width="600">


#### Other modules

##### `PersistenceModule`

The `PersistenceModule` is used to persist and read from the Database all the entities related to Safenet attestations, settlements and challenges, providing utility methods via `PersistenceService`.

##### `StatusModule`

The `StatusModule` exposes two endpoints to facilate integration and monitoring:
- `GET /api/v1/status/about` to retrieve the details of the Validator configuration
- `GET /api/v1/status/health` to retrieve the health of the Validator (DB connection, Ethereum node connection, events listeners)


<a name="development-guide"/>

## Development guide

### Getting started

#### Requirements

- Node.js 22+
- NPM 10+
- Docker & Docker Compose

#### Installing

To install the dependencies and configure the app, you can use the following commands:

```shell
$ npm install
$ cd validator-service
$ cp .env.sample.yaml .env.yaml ## Create a new .env.yaml file and populate it with the correct values
```

#### Running the app

To run the app locally, you can use the following commands:

```shell
$ docker compose -f docker-compose.yml --profile dev up  ## Run the PostgreSQL and Redis with Docker Compose
$ npm run start:dev ## Run the app in development mode
```

### Linter

You can run the linter with the following command:

```shell
$ npm run lint ## Lint the code
```

### Run tests

You can run the tests with the following commands:


```shell
$ npm run test ## Run unit tests
$ npm run test:e2e ## Run end-to-end tests
$ npm run test:cov ## Generate a coverage report
```


<a name="installation-guide"/>

## Installation guide

### Docker-Compose

Docker Compose is the recommended method to run Safenet Validator in production. Below are the steps to deploy Safenet Validator with Docker Compose.

#### Step 1: Configuration file `.env.yaml`

Create and populatea new `.env.yaml` file. See [.env.yaml.sample](.env.yaml.sample) for the full list of configuration options.

```yaml
node_env: development
port: 3000
log_level: DEBUG
cors:
  origins: '*'
db:
  type: postgresql
  logging: [] #['query', 'error', 'info', 'schema', 'log']
  postgresql:
    host: {{ env.SAFENET_DATABASE_HOST }}
    port: {{ env.SAFENET_DATABASE_PORT }}
    username: {{ env.SAFENET_DATABASE_USER }}
    password: {{ env.SAFENET_DATABASE_PASSWORD }}
    database: {{ env.SAFENET_DATABASE_NAME }}

(...)
```

#### Step 2: Configure your Docker-Compose file

Create a new `docker-compose.yml` file.

```yaml
services:
  validator-db:
    image: postgres
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=postgres
      - POSTGRES_DB=safenet-validator
    volumes:
      - ./pgdata:/var/lib/postgresql/data
    ports:
      - '5432:5432'

  validator-redis:
    image: redis
    volumes:
      - ./redis-data:/data

  validator-api:
    image: safeglobal/safenet-validator:latest
    environment:
      NODE_ENV: production
      CONFIG_YAML: /app/.env.yaml
      SAFENET_DATABASE_HOST: validator-db
      SAFENET_DATABASE_PORT: 5432
      SAFENET_DATABASE_USER: postgres
      SAFENET_DATABASE_PASSWORD: postgres
      SAFENET_DATABASE_NAME: safenet-validator
      SAFENET_REDIS_HOST: validator-redis
      SAFENET_REDIS_PORT: 6379
    ports:
      - '3000:3000'
    volumes:
      - ./.env.yaml:/app/.env.yaml
    depends_on:
      - validator-db
      - validator-redis
```

#### Step 3: Run Safenet Validator

Finally, run the Safenet Validator and its dependencies with the following command:

```shell
$ docker compose up -d ## Run the Safenet Validator and its dependencies in detached mode
$ docker compose logs -f validator-api ## Follow the logs of the Safenet Validator
```

### Kubernetes (Helm chart)

In the future, we will provide a Helm chart to deploy Safenet Validator in a Kubernetes cluster.

