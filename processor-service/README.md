
# Safenet Processor Service

> :warning: **Active Development**  
> This codebase is actively under development. The documentation may not always be fully up to date.

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Development guide](#development-guide)
- [Installation guide](#installation-guide)

<a name="overview"/>

## Overview

The **Safenet Processor** is a specialized service integrating the **[Safenet Protocol](../contracts/README.md)** and designed to support decentralized applications that require secure, scalable, and efficient cross-chain transaction processing. It enhances transaction execution across the **EVM ecosystem and beyond**, enabling seamless interactions for third-party applications.

### Features

The Safenet Processor provides the following key functionalities:

- **Deploy Safenet-Enabled Smart Accounts**: Deploys a **Safe Smart Account** with Safenet features enabled, including the `SafenetGuard` and `SafenetSettlementEngine` modules, across multiple supported chains.
- **Retrieve Account Details**: Fetches details of a Safenet account, including its **multi-chain** or **unified account** structure.
- **Unified Balance Retrieval**: Aggregates and retrieves the **unified balance** of a Safenet account across multiple chains.
- **JSON-RPC Integration**: Provides a JSON-RPC endpoint to override **ERC20 balance queries** with the **unified balance** (facilitating third-party integrations).
- **Transaction Execution & Relaying**: Picks up end-user signed Safe transactions, executes them, and relays them on their behalf. If needed, the processor (via its Liquidity Providers) provisions liquidity on the target/spend chain.
- **Optimistic Settlement & Refunds**: Initiates and executes the settlement on the **debit chain** to refund provisioned liquidity.
- **Challenge Handling**: Manages the challenge process if a [Validator](../validator-service/README.md) disputes a settlement.

### Account Registration Flow

Currently, Safenet links Safe Smart-Accounts into a Safenet account if:
1. They share the same address.
2. They have the `SafenetGuard` installed.
3. They have the `SafenetSettlementEngine` module enabled.

#### Same-Address Principle

A Safenet account is identified by the Safe address of the Safe Smart-Accounts deployed on multiple chains. This address is stored under a field called `handle`, which could potentially be used in the future to link Safe Smart-Accounts that do not share the same address (leveraging naming protocols such as ENS)

#### Deployment Flow

There are currently two ways to activate Safenet (i.e enable `SafenetGuard` and `SafenetSettlementEngine` module) on a Safe Smart-Account:
1. **Manual Activation**: The user triggers a batch transaction to enable the `SafenetGuard` and `SafenetSettlementEngine` module.
2. **API Deployment** (`POST /api/v1/account/deploy`): Facilitates the sponsored deployment of multiple Safe Smart-Accounts on all Safenet-supported networks, using the same address with Safenet enabled by default.
  > _Note: This feature is intended to be offered to a restricted list of addresses._

#### Registration Flow

Regardless of whether the user enables their Safenet account manually or via API, an Events Listener tracks `ChangedGuard` events and registers the Safe Smart-Account and Safenet account in the Processor's database.

> _Note: For manual deployment, the Processor verifies the validity of the Safe Smart-Account using a storage proof comparison to ensure there are no additional modules that could prevent settlement and that the guard is correctly configured._

Once registered, the Processor exposes an API endpoint `GET /api/v1/account/:handle` to retrieve Safenet account details, including Safe Smart-Accounts on each chain and available guarantees.

#### Guarantee Installation

While the Safenet protocol provides built-in guarantees, users can deploy additional guarantees. The Processor listens for the events `GuaranteeInstalled`, `GuaranteeUninstalled`, and `GuaranteeUnregistered` to maintain an up-to-date list of guarantees for a Safenet account.


### Unified Balance

After successfully enabling Safenet on multiple Safe Smart-Accounts across several chains, the Processor offers two ways to retrieve the **Unified Balance** (i.e Aggregated Balance) of a Safenet account.

> _Note: The Unified Balance includes the aggregated balances across all activated networks, minus any settlement amounts in progress and open allowances._

1. **Via API**: By calling `GET /api/v1/balances/:handle`.
2. **Via Ethereum JSON-RPC**: A JSON-RPC wrapper captures requests and returns the unified balance for supported Safenet tokens when calling `ERC20.balanceOf(address)`.  
  > _Note: This currently works with both direct calls and multi-call requests._

### Transaction Execution Flow

The transaction execution follows two paths:

#### 1. Without liquidity provisioning

The `SafenetGuard` attached to the Safe Smart-Account acts as a co-signer, requiring a signature for every transaction, whether or not liquidity provisioning is needed for a supported token.

For transactions that **do not require liquidity provisioning** (e.g `safe.addOwner(...)`, `governance.vote(...)`) or involve tokens **not supported** by Safenet and its liquidity providers, the processor can still **co-sign and relay** the transaction on behalf of the End User. However, transactions must be rejected if:
- The user attempts to add an additional module that could prevent settlement.
- The user attempts to opt out of Safenet while a settlement is pending.
- _TBC_

> _Note: For invalid transactions mentioned above, the user must opt out of Safenet with a delay via `SafenetGuard.ApprovedTxHash`, ensuring the Processor settles any pending settlements during this delay._

> _Note: Verification are achieved via transaction simulation through Tenderly Simulation API._

#### 2. With liquidity provisioning

If an End User wants to leverage liquidity from one chain to another for a **supported Safenet token** (e.g transferring USDC on Arbitrum while holding USDC in a Polygon Safe), the processor detects the required amount of USDC on the spend chain from the `SafeTx` data and triggers the `SafenetEntryPoint` to provision liquidity and execute the End User's Safe Smart-Account transaction.

However, the following conditions must be met:
- The End User is **registered with Safenet** and has locked assets through the `SafenetGuard` and `SafenetSettlementEngine` module.
- The End User has **sufficient locked funds** (i.e Unified Balance = assets available on other chains within the Safenet account minus pending settlement or open allowances) to settle cross-chain transactions.
- The End User’s **guarantees** have been validated.
- The Processor or a liquidity provider has **sufficient available liquidity** to provision funds on the target/spend chain.

After execution, the `SafenetEntryPoint` triggers an `SafenetAttestation` event, which the Processor listens to in order to validate the successful transaction execution and prepare for the settlement process.

## Settlement flow

After a successful Safenet transaction execution with liquidity provisioning, the Processor initiates the **Settlement process** to refund the liquidity provider for the assets provisioned on the Spend chain. This process follows an **optimistic model**, where all settlements are considered valid unless challenged by a Validator within the **challenge period**.


### Settlement Initiation


Once a transaction is executed, the Processor retrieves the latest **Attestation**, which contains details of the transaction, including:

- `Attestation` and `SafeTx` data
- Spend amount, token, and chain
- Debit amount(s), token(s), and chain(s)

Each debit is assigned a unique **settlement hash (`settlementHash`)**, computed from the attestation data. The Processor then calls `SafenetSettlementEngine.init(...)` to initiate the settlement process. This requires the Processor to lock collateral in ETH, discouraging invalid settlements. Upon initiation, the SettlementEngine emits `SettlementInitiated(settlementHash)` which the Processor listens to in order to track active settlements.


### Settlement Execution & Challenge 

#### Happy path: Settlement Execution

If no challenge is raised during the challenge period, the Processor proceeds with finalizing the settlement by calling `SafenetSettlementEngine.execute(settlementHash)` in order to:

- Refunds the Liquidity Provider: The End User’s assets are debited and transferred to the Liquidity Provider.
- Returns the Processor’s Collateral: The locked ETH collateral is refunded.

Upon execution, the SettlementEngine emits `SettlementExecuted(settlementHash)` which the Processor listens to, marking the settlement as finalized.


#### Sad path: Challenge flow

If a Validator challenges the settlement within the challenge period, they call `SafenetSettlementEngine.challenge(settlementHash)` which emits `SettlementChallenge(settlementHash)`. The Processor must then take one of two actions:

- **If the Settlement is Invalid**
The Processor does nothing, loses its collateral, and the Validator wins the challenge.

- **If the Settlement is Valid**
The Processor must prove the validity of the settlement:

1. Transmit the Attestation from the Spend Chain to the Home Chain via `SafenetEntryPoint.sendAttestation(...)`
2. Verify the Attestation on the Home Chain `SafenetProtocolGuarantees.prove(...)`, then bridge the verification proof to the Debit Chain via `SafenetAttestationHandler.bridgeVerificationReceipt(...)`
3. Finalize the Settlement: Once verified, the SettlementEngine emits `SettlementProven(settlementHash)`, the Processor then calls `SafenetSettlementEngine.execute(settlementHash)` to refund the liquidity provider and return double the collateral (Processor’s original collateral + Validator’s challenge stake)


### Conclusion

This architecture ensures a secure, efficient, and trust-minimized mechanism for cross-chain settlement. The optimistic model maximizes speed while the challenge mechanism upholds security and accountability.


<a name="architecture"/>

## Architecture

### Technologies

The Processor Service is developed in TypeScript and built using the following frameworks and libraries:

- **[NestJS Framework](https://docs.nestjs.com/)** – A progressive Node.js framework for building scalable server-side applications.

#### Database & ORM
- **[TypeORM](https://typeorm.io/)** – An Object-Relational Mapper (ORM) for TypeScript and JavaScript.

#### Async Tasks & Queue Management
- **[BullMQ](https://docs.bullmq.io/)** – A robust queue system for handling asynchronous jobs with Redis.

#### Ethereum Integration
- **[Viem](https://viem.sh/)** – A lightweight and modular Ethereum client for interacting with blockchain data.
- **[Ethereumjs/trie](https://www.npmjs.com/package/@ethereumjs/trie)** – A JavaScript implementation of Ethereum's Merkle Patricia Trie.

#### Safe Integration
- **[APIKit](https://www.npmjs.com/package/@safe-global/api-kit/)** – A library for interacting with Safe’s API.
- **[ProtocolKit](https://www.npmjs.com/package/@safe-global/protocol-kit/)** – A library for managing Safe smart contracts.
- **[TypesKit](https://www.npmjs.com/package/@safe-global/types-kit/)** – Type definitions for Safe integrations.

#### Schema Validation
- **[Zod](https://zod.dev/)** – A TypeScript-first schema declaration and validation library.

#### Logging
- **[Pino](https://github.com/pinojs/pino)** – A high-performance logging library for Node.js.

#### Miscellaneous Utilities
- **[Lodash](https://lodash.com/)** – A utility library for JavaScript.
- **[RPC](https://open-rpc.org/)** – OpenRPC specification for defining and documenting JSON-RPC APIs.
- **[Swagger](https://swagger.io/)** – API documentation and testing tools.

> _Note: Find more dependencies in the [package.json](./package.json) file._

#### Required 3rd-Party Services
- **[Safe Transactions-Service](https://docs.safe.global/core-api/transaction-service-overview)** – Provides off-chain transaction indexing for Safe.
- **[Safe Events Service](https://github.com/safe-global/safe-events-service)** – Provides real-time event notifications for Safe.
- **[PostgreSQL](https://www.postgresql.org/)** – The relational database used by the service.
- **[Redis](https://redis.io/)** – In-memory data structure store used for caching and queue management.
- **[Tenderly Simulation API](https://docs.tenderly.co/simulations)** – Used for simulating Ethereum transactions.

### Shared Components

The Safenet monorepo includes a shared project, [`nestjs-shared`](../nestjs-shared/README.md), which is used by both the Processor and Validator services. It provides:

- **Ethereum utilities** – Common RPC handling, event listeners, ERC-20 interactions, and more.
- **Relayer** – A shared relayer service to relay transactions on-chain.
- **Queue management** – Registering queues and distributing asynchronous tasks.
- **Safe integration** – Interactions with Safe’s Transaction-Service, Protocol-Kit, API-Kit, and storage proof mechanisms.
- **Safenet core methods** – Common logic shared across Safenet services.
- **Data validation** – Reusable validation utilities.


### Database Schema

The Processor uses a PostgreSQL database to store all Safenet-related data.

<img src="./docs/database_schema.png" width="800">

### Components

Using NestJS framework, the Processor is composed of several modules that compose together to provide the Safenet services.

#### Major modules

#### `AccountModule`

The Account Module is compose of three main flows:

<img src="./docs/account_onboarding.png" width="600">

**Account Deployment**

The `AccountController` exposes an endpoint `/api/v1/account/deploy` to deploy a new Safenet account on all supported chain (configuration key: `chains: [1, 10, ...]`). It takes care of
1. Build the `initializer` bytecode to deploy the Safes including the owner(s), threshold, `setupToL2` (same address on all chains), `SafenetGuard` and `SafenetSettlementEngine` modules.
2. Relay the transaction via `RelayerModule`

```typescript
POST /api/v1/account/deploy 
{
  value: {
    account: {
      owners: ['0x0000000000000000000000000000000000000001'],
      threshold: 1
    },
    saltNonce: '0'
  }
}
```

**Account Registration**

The account registration is triggered by the `ChangedGuard` event emitted by the `SafenetGuard` module depending on the `guard` value:
- If `guard=={config.guards[chainId].address}`, the account is registered.
- If `guard!={config.guards[chainId].address}`, the account is unregistered.

Registration consists of:
1. Checking if the storage proof is correct - if not, it throws an error
2. Checking if the account exists - if not, it creates a new account (`handle={safe.address}`)
3. Checking if the Safe is already attached to the account - if not, link it, if it is, activate it
4. Saving the account in the database (table `safenet_account` and `safenet_safe`)

Unregistration consists of:
1. Checking if the account exists - if not, it throws an error
2. Checking if the Safe is attached to the account - if not, it throws an error
3. Deactivating the Safe (`active=false`)
4. Saving the account in the database (table `safenet_account` and `safenet_safe`)


**Account Retrieval**

The AccountModule exposes an endpoint `/api/v1/account/:handle` to retrieve the Safenet account details, including the Safes and guarantees.

```typescript
GET /api/v1/account/0x0000000000000000000000000000000000000001
{
    handle: '0x0000000000000000000000000000000000000001',
    safes: [
    {
        chainId: 1,
        address: '0x0000000000000000000000000000000000000001',
        guard: '0x0000000000000000000000000000000000000002'
    }
    ],
    guarantees: []
}
```

**Account Opt-Out**

> TO BE COMPLETED


**Guarantee Registration**

<img src="./docs/account_guarantee_install.png" width="600">

The `AccountModule` is maintaining a list of guarantees for each Safenet account by listening to the `GuaranteeInstalled`, `GuaranteeUninstalled` and `GuaranteeUnregistered` events.

- `GuaranteeInstalled`: Add the guarantee to the list for the account
- `GuaranteeUninstalled`: Remove the guarantee from the list for the account
- `GuaranteeUnregistered`: Remove the guarantee from the list for ALL accounts


#### `BalanceModule`

The `BalanceModule` is used to retrieve the Unified Balance of a Safenet account and exposes it via the `GET /api/v1/balances/:handle` endpoint.

The Unified Balance is computed as follows: (for all supported tokens)
- The balance of the Safenet-enabled Safe Smart-Account on all chains
- Minus the amount pre-funded by the processor and not settled yet
- Minus the amount of allowances granted to external parties

<img src="./docs/balance_unified.png" width="600">

```typescript
GET /api/v1/balances/0x0000000000000000000000000000000000000001
{
  USDC: "9900000"
}
```

#### `TransactionModule`

The `TransactionModule` is used to execute Safenet transactions on behalf of the End User. The flow is highly events-driven and leverages the `safenet_transaction_queue` queue as well as an Events Listener to listen to the `SafenetAttestation` event.

<img src="./docs/transaction_execution.png" width="600">

**Here is the flow of the transaction execution**

1. Pick up the transaction from the Safe Transactions Service
   - The Processor can leverage the `WebHooksModule` to receive notifications from the Safe Transactions Service (for Production)
   - Alternatively, the Processor can poll the Safe Transactions Service every minutes to pick up new transactions (for Development)

2. Each transaction is enqueued in the `safenet_transaction_queue` queue

3. The message enqueued in the `safenet_transaction_queue` queue is consumed and executed
   - Validate the Safe transaction (confirmations threshold reached)
   - Validate the Safe Smart-Account is registered with Safenet
   - Validate the Safe transaction is valid (simulation) and not doing anything that could harm the Processor
   - Extract the Spend and Debit amounts (if any)
   - If the transaction doesn't involve token transfers or tokens that are not supported by Safenet (no Spend and Debit)
     - The transaction is executed directly and relayed by the Processor (co-signer)
   - If the transaction involves token transfers or tokens that are supported by Safenet (Spend and Debit)
     - Validate the Safenet account has enough Unified Balance to cover the transaction
     - Validate the Guarantees are passing the validation
     - Validate the Liquidity Providers have enough liquidity to provision the transaction
     - The transaction is executed by the Processor and relayed to the EntryPoint in order to provision liquidity and execute the transaction
     - Store all the information in the database (table `safenet_transaction`, `safenet_transaction_safetx`, `safenet_transaction_spends`, `safenet_transaction_debits` and `safenet_transaction_records`) with `safenet_transaction.status=SUBMITTED` and `safenet_transaction_debit.status=PENDING`

4. A `SafenetAttestation` event is triggered by the EntryPoint and the Processor listens to it in order to confirm the succesfull execution of the transaction
   - Pre-compute the settlementHashes for all debits
   - Update the `safenet_transaction` table with `safenet_transaction.status=EXECUTED` and `safenet_transaction_debit.status=READY` (ready to be settled)

**API endpoints**
To facilitate integration by third-parties, the `TransactionModule` exposes two endpoints:
 - `/api/v1/transaction/details/:chainId/:safeTxHash` to retrieve the details of a Safenet transaction, including the status of the transaction and the debits.
 - `/api/v1/transaction/simulate/:chainId` to simulate a Safenet transaction


#### `SettlementModule`

The `SettlementModule` is used to initiate & finalize settlements as well as handle challenges.

The following diagram shows the state machine of the settlement process:

<img src="./docs/settlement_state_machine.png" width="600">


**Flow: Happy Path**

<img src="./docs/settlement_init.png" width="600">

- After a successful transaction execution, the Processor can initiate the settlement. A scheduler is responsible for finding `READY` debits and enqueue them in the `safenet_settlement_init_queue` queue.
- The `safenet_settlement_init_queue` queue is consuming the debits and calling `SafenetSettlementEngine.init(settlementHash)` to initiate the settlement.
- An Events Listener is listening to the `SettlementInitiated(settlementHash)` event and update the `safenet_transaction_debit` table with `safenet_transaction_debit.status=INITIATED` and `safenet_transaction_debit.initTxHash=txHash` and `safenet_transaction_debit.initAt=blockTime`.


<img src="./docs/settlement_execution.png" width="600">

- A scheduler is responsible for finding `INITIATED` debits where the `challenge_period` has passed (`initAt + challenge_period < now()`) and enqueue them in the `safenet_settlement_execute_queue` queue.
- The `safenet_settlement_execute_queue` queue is consuming the debits and calling `SafenetSettlementEngine.execute(settlementHash)` to finalize the settlement.
- An Events Listener is listening to the `SettlementExecuted(settlementHash)` event and update the `safenet_transaction_debit` table with `safenet_transaction_debit.status=EXECUTED` and `safenet_transaction_debit.executionTxHash=txHash` and `safenet_transaction_debit.executedAt=blockTime`.

**Flow: Sad Path**

If a Validator challenges the settlement within the challenge period, they call `SafenetSettlementEngine.challenge(settlementHash)` which emits `SettlementChallenge(settlementHash)` and store the details of the challenge in the `safenet_transaction_challenge` table. Then the Processor must then take one of two actions:

- **If the Settlement is Invalid**
The Processor does nothing  and the Validator wait until the Validator finalize the challenge. The Processor must listen for the `SettlementInvalidated(settlementHash)` event and update the `safenet_transaction_debit` table with `safenet_transaction_debit.status=FAILED` and `safenet_transaction_challenge.status=VALID` in order to end the settlement process.

- **If the Settlement is Valid**

<img src="./docs/settlement_challenge.png" width="600">

The Processor must prove the validity of the settlement:
1. Transmit the Attestation from the Spend Chain to the Home Chain via `SafenetEntryPoint.sendAttestation(...)` and mark the challenge as `WAITING` (waiting for the proof)
2. Verify the Attestation on the Home Chain `SafenetProtocolGuarantees.prove(...)`, then bridge the verification proof to the Debit Chain via `SafenetAttestationHandler.bridgeVerificationReceipt(...)`
3. Finalize the Settlement: Once verified, the SettlementEngine emits `SettlementProven(settlementHash)`, the Processor can mark the challenge as `INVALID`, the debit as `PROVEN` and then calls `SafenetSettlementEngine.execute(settlementHash)` to refund the liquidity provider and return double the collateral (Processor’s original collateral + Validator’s challenge stake)
4. The Processor will receive a `SettlementExecuted(settlementHash)` event and update the `safenet_transaction_debit` table with `safenet_transaction_debit.status=EXECUTED` (similar to the happy path)

> _Note: This doesn't include custom guarantees proving_

#### Other modules

##### `PersistenceModule`

The `PersistenceModule` is used to persist and read from the Database all the entities related to Safenet accounts, Safes, Safenet transactions, settlements, etc, providing utility methods via `AccountPersistence`, `TransactionPersistence`, `SettlementPersistence` and `ChallengePersistence` services.

##### `JSONRPCModule`

The `JSONRPCModule` exposes an endpoint `POST /api/v1/jsonrpc/:chainId` and is used to intercept JSON-RPC requests to an Ethereum node and override the `ERC20.balanceOf(address)` method to return the Unified Balance of the Safenet account.

It currently overrides direct calls to `ERC20.balanceOf(address)` method as well as `MultiCall3.tryAggregate` method for all supported tokens on all supported chains.

##### `SimulationModule`

The `SimulationModule` is used to simulate transactions on the target chain (leveraging [Tenderly Simulation API](https://docs.tenderly.co/simulations)). It is used to verify if a transaction is valid before it is executed.

##### `WebHooksModule`

The `WebHooksModule` exposes an endpoint `POST /api/v1/webhooks` to receive webhooks from the [Safe Events Service](https://github.com/safe-global/safe-events-service) everytime a Safe transaction is created or confirmed in order to enqueue the transaction for execution (in the queue `safenet_transaction_queue`).

##### `StatusModule`

The `StatusModule` exposes two endpoints to facilate integration and monitoring:
- `GET /api/v1/status/about` to retrieve the details of the Processor configuration (Guards, Settlement Engines, Tokens supported, etc.)
- `GET /api/v1/status/health` to retrieve the health of the Processor (DB connection, Ethereum node connection, events listeners)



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
$ cd processor-service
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

Docker Compose is the recommended method to run Safenet Processor in production. Below are the steps to deploy Safenet Processor with Docker Compose.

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
  processor-db:
    image: postgres
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=postgres
      - POSTGRES_DB=safenet-processor
    volumes:
      - ./pgdata:/var/lib/postgresql/data
    ports:
      - '5432:5432'

  processor-redis:
    image: redis
    volumes:
      - ./redis-data:/data

  processor-api:
    image: safeglobal/safenet-processor:latest
    environment:
      NODE_ENV: production
      CONFIG_YAML: /app/.env.yaml
      SAFENET_DATABASE_HOST: processor-db
      SAFENET_DATABASE_PORT: 5432
      SAFENET_DATABASE_USER: postgres
      SAFENET_DATABASE_PASSWORD: postgres
      SAFENET_DATABASE_NAME: safenet-processor
      SAFENET_REDIS_HOST: processor-redis
      SAFENET_REDIS_PORT: 6379
    ports:
      - '3000:3000'
    volumes:
      - ./.env.yaml:/app/.env.yaml
    depends_on:
      - processor-db
      - processor-redis
```

#### Step 3: Run Safenet Processor

Finally, run the Safenet Processor and its dependencies with the following command:

```shell
$ docker compose up -d ## Run the Safenet Processor and its dependencies in detached mode
$ docker compose logs -f processor-api ## Follow the logs of the Safenet Processor
```

### Kubernetes (Helm chart)

In the future, we will provide a Helm chart to deploy Safenet Processor in a Kubernetes cluster.

