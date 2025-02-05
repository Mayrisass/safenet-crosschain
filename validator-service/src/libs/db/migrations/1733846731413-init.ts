import { MigrationInterface, QueryRunner } from 'typeorm'

export class Init1733846731413 implements MigrationInterface {
  name = 'Init1733846731413'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "safenet_events_listener"
                                 (
                                     "jobName"            character varying NOT NULL,
                                     "chainId"            integer           NOT NULL,
                                     "lastProcessedBlock" bigint            NOT NULL,
                                     "createdAt"          TIMESTAMP         NOT NULL DEFAULT now(),
                                     "updatedAt"          TIMESTAMP         NOT NULL DEFAULT now(),
                                     CONSTRAINT "PK_6d23832e43d35f8a7dd4a733a10" PRIMARY KEY ("jobName", "chainId")
                                 )`)
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction"
                                         (
                                             "id"                    uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"             TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"             TIMESTAMP         NOT NULL DEFAULT now(),
                                             "safe"                  character varying NOT NULL,
                                             "chainId"               integer           NOT NULL,
                                             "liquidityProvider"     character varying NOT NULL,
                                             "status"                character varying NOT NULL DEFAULT 'SUBMITTED',
                                             "fulfillmentTxHash"     character varying NOT NULL,
                                             "fulfilledAt"           TIMESTAMP NOT NULL,
                                             "attestationHash"       character varying NOT NULL,
                                             CONSTRAINT "PK_safenet_transaction" PRIMARY KEY ("id")
                                         )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_spend"
                                         (
                                             "id"                uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "txId"              uuid              NOT NULL,
                                             "token"             character varying NOT NULL,
                                             "amount"            bigint            NOT NULL,
                                             CONSTRAINT "PK_safenet_transaction_spend" PRIMARY KEY ("id")
                                         )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_debit"
                                         (
                                             "id"                uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "txId"              uuid              NOT NULL,
                                             "chainId"           integer           NOT NULL,
                                             "safe"              character varying NOT NULL,
                                             "token"             character varying NOT NULL,
                                             "amount"            bigint            NOT NULL,
                                             "feeBeneficiary"    character varying NOT NULL,
                                             "feeAmount"         bigint            NOT NULL,
                                             "status"            character varying NOT NULL DEFAULT 'PENDING',
                                             "index"             integer           NOT NULL,
                                             "settlementHash"    character varying NOT NULL,
                                             "initTxHash"        character varying,
                                             "initAt"            TIMESTAMP,
                                             "challengedTxHash"  character varying,
                                             "challengedAt"      TIMESTAMP,
                                             "executedTxHash"    character varying,
                                             "executedAt"        TIMESTAMP,
                                             CONSTRAINT "PK_safenet_transaction_debit" PRIMARY KEY ("id")
                                         )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_record"
                                         (
                                             "id"                uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "txId"              uuid              NOT NULL,
                                             "recorder"          character varying NOT NULL,
                                             "data"              character varying NOT NULL,
                                             "kind"              character varying NOT NULL,
                                             CONSTRAINT "PK_safenet_transaction_record" PRIMARY KEY ("id")
                                         )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_challenge"
                                         (
                                             "id"                uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "settlementHash"    character varying NOT NULL,
                                             "chainId"           integer           NOT NULL,
                                             "status"            character varying NOT NULL,
                                             "challengedBy"      character varying NOT NULL,
                                             "challengedTxHash"  character varying NOT NULL,
                                             "challengedAt"      TIMESTAMP         NOT NULL,
                                             CONSTRAINT "PK_safenet_transaction_challenge" PRIMARY KEY ("id")
                                         )`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_spend"
                ADD CONSTRAINT "FK_safenet_transaction_txId" FOREIGN KEY ("txId") REFERENCES "safenet_transaction" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                ADD CONSTRAINT "FK_safenet_transaction_txId" FOREIGN KEY ("txId") REFERENCES "safenet_transaction" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_record"
                ADD CONSTRAINT "FK_safenet_transaction_txId" FOREIGN KEY ("txId") REFERENCES "safenet_transaction" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "safenet_transaction_spend" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_debit" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_record" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`DROP TABLE "safenet_events_listener"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_spend"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_debit"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_record"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_challenge"`)
  }
}
