import { MigrationInterface, QueryRunner } from 'typeorm'

export class Init1731418902757 implements MigrationInterface {
  name = 'Init1731418902757'

  public async up(queryRunner: QueryRunner): Promise<void> {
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
                 "fulfillmentTxHash"     character varying ,
                 CONSTRAINT "PK_safenet_transaction" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_safetx"
             (
                 "id"                    uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "createdAt"             TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt"             TIMESTAMP         NOT NULL DEFAULT now(),
                 "txId"                  uuid              NOT NULL,
                 "safe"                  character varying NOT NULL,
                 "chainId"               integer           NOT NULL,
                 "safeTxHash"            character varying NOT NULL,
                 "to"                    character varying NOT NULL,
                 "value"                 bigint            NOT NULL,
                 "data"                  character varying NOT NULL,
                 "operation"             character varying NOT NULL,
                 "safeTxGas"             bigint            NOT NULL,
                 "baseGas"               bigint            NOT NULL,
                 "gasPrice"              bigint            NOT NULL,
                 "gasToken"              character varying NOT NULL,
                 "refundReceiver"        character varying NOT NULL,
                 "signatures"            character varying NOT NULL,
                 CONSTRAINT "PK_safenet_transaction_safetx" PRIMARY KEY ("id")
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
                 "token"             character varying NOT NULL,
                 "amount"            bigint            NOT NULL,
                 "feeBeneficiary"    character varying NOT NULL,
                 "feeAmount"         bigint            NOT NULL,
                 "status"            character varying NOT NULL DEFAULT 'PENDING',
                 "initTxHash"        character varying,
                 "executionTxHash"   character varying ,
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
      `CREATE TABLE "safenet_account_guarantee"
             (
                 "id"        uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "guarantee" character varying NOT NULL,
                 "accountId" uuid              NOT NULL,
                 CONSTRAINT "PK_safenet_account_guarantee" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_safe"
             (
                 "address"   character varying NOT NULL,
                 "chainId"   integer           NOT NULL,
                 "accountId" uuid             NOT NULL,
                 "guard"     character varying NOT NULL,
                 "active"    boolean           NOT NULL DEFAULT TRUE,
                 CONSTRAINT "PK_safenet_safe" PRIMARY KEY ("address", "chainId")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_account"
             (
                 "id"        uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "handle"    character varying NOT NULL,
                 "createdAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 CONSTRAINT "UC_safenet_account_handle" UNIQUE ("handle"),
                 CONSTRAINT "PK_safenet_account" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_recipient_signature_request"
             (
                 "id"        uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "createdAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 "safe"      character varying NOT NULL,
                 "chainId"   integer           NOT NULL,
                 "message"   character varying NOT NULL,
                 "recipient" character varying NOT NULL,
                 "token"     character varying NOT NULL,
                 "amount"    bigint            NOT NULL,
                 "signature" character varying,
                 CONSTRAINT "PK_safenet_recipient_signature_request" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_account_guarantee"
                ADD CONSTRAINT "FK_safenet_account_accountId" FOREIGN KEY ("accountId") REFERENCES "safenet_account" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_safe"
                ADD CONSTRAINT "FK_safenet_account_accountId" FOREIGN KEY ("accountId") REFERENCES "safenet_account" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_safetx"
                ADD CONSTRAINT "FK_safenet_transaction_txId" FOREIGN KEY ("txId") REFERENCES "safenet_transaction" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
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
    await queryRunner.query(`ALTER TABLE "safenet_account_guarantee" DROP CONSTRAINT "FK_safenet_account_accountId"`)
    await queryRunner.query(`ALTER TABLE "safenet_safe" DROP CONSTRAINT "FK_safenet_account_accountId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_safetx" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_spend" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_debit" DROP CONSTRAINT "FK_safenet_transaction_txId"`)
    await queryRunner.query(`ALTER TABLE "safenet_transaction_record" DROP CONSTRAINT "FK_safenet_transaction_txId"`)

    await queryRunner.query(`DROP TABLE "safenet_recipient_signature_request"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_safetx"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_spend"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_debit"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_record"`)
    await queryRunner.query(`DROP TABLE "safenet_safe"`)
    await queryRunner.query(`DROP TABLE "safenet_account_guarantee"`)
    await queryRunner.query(`DROP TABLE "safenet_account"`)
  }
}
