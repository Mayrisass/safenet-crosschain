import { MigrationInterface, QueryRunner } from 'typeorm'

export class Init1731418902757 implements MigrationInterface {
  name = 'Init1731418902757'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction"
             (
                 "id"             uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "createdAt"      TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt"      TIMESTAMP         NOT NULL DEFAULT now(),
                 "safe"           character varying NOT NULL,
                 "chainId"        integer           NOT NULL,
                 "safeTxHash"     character varying NOT NULL,
                 "to"             character varying NOT NULL,
                 "value"          bigint            NOT NULL,
                 "data"           character varying NOT NULL,
                 "operation"      character varying NOT NULL,
                 "safeTxGas"      bigint            NOT NULL,
                 "baseGas"        bigint            NOT NULL,
                 "gasPrice"       bigint            NOT NULL,
                 "gasToken"       character varying NOT NULL,
                 "refundReceiver" character varying NOT NULL,
                 "signatures"     character varying NOT NULL,
                 "fundsReqToken"  character varying NOT NULL,
                 "fundsReqAmount" bigint            NOT NULL,
                 "processor"      character varying NOT NULL,
                 "executionHash"  character varying NOT NULL,
                 CONSTRAINT "PK_de44799d3ddca9512d1cbc200eb" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_transaction_funds_settlement"
             (
                 "id"             uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "createdAt"      TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt"      TIMESTAMP         NOT NULL DEFAULT now(),
                 "token"          character varying NOT NULL,
                 "chainId"        integer           NOT NULL,
                 "amount"         bigint            NOT NULL,
                 "settlementHash" character varying,
                 "status"         character varying NOT NULL DEFAULT 'PROCESSING',
                 "transaction"    uuid              NOT NULL,
                 CONSTRAINT "PK_4f8b5cb5c0a620b9c89e636c71a" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_be41ddbe1b23a35de85abd6b76" ON "safenet_transaction_funds_settlement" ("transaction") `
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_account_guarantee"
             (
                 "id"        uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "guarantee" character varying NOT NULL,
                 "accountId" uuid              NOT NULL,
                 CONSTRAINT "PK_8a9fb6ab9eb1bbeec6d1cbee9b3" PRIMARY KEY ("id")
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
                 CONSTRAINT "PK_fdd243e98914e15ce85ca2b5707" PRIMARY KEY ("address", "chainId")
             )`
    )
    await queryRunner.query(
      `CREATE TABLE "safenet_account"
             (
                 "id"        uuid              NOT NULL DEFAULT uuid_generate_v4(),
                 "handle"    character varying NOT NULL,
                 "createdAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 "updatedAt" TIMESTAMP         NOT NULL DEFAULT now(),
                 CONSTRAINT "UC_handle"        UNIQUE ("handle"),
                 CONSTRAINT "PK_a324fc46b81143ec8e2edaec7043adcc" PRIMARY KEY ("id")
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
                 CONSTRAINT "PK_2e9a40ceb76fbe7ef94535e9f60" PRIMARY KEY ("id")
             )`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_funds_settlement"
                ADD CONSTRAINT "FK_be41ddbe1b23a35de85abd6b766" FOREIGN KEY ("transaction") REFERENCES "safenet_transaction" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_account_guarantee"
                ADD CONSTRAINT "FK_5d71a5ec2db9fb61c7b1cbcac46" FOREIGN KEY ("accountId") REFERENCES "safenet_account" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_safe"
                ADD CONSTRAINT "FK_07e88d9f5aa94209ae86b7704209" FOREIGN KEY ("accountId") REFERENCES "safenet_account" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "safenet_account_guarantee" DROP CONSTRAINT "FK_5d71a5ec2db9fb61c7b1cbcac46"`)
    await queryRunner.query(`ALTER TABLE "safenet_safe" DROP CONSTRAINT "FK_07e88d9f5aa94209ae86b7704209"`)
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_funds_settlement" DROP CONSTRAINT "FK_be41ddbe1b23a35de85abd6b766"`
    )
    await queryRunner.query(`DROP TABLE "safenet_recipient_signature_request"`)
    await queryRunner.query(`DROP TABLE "safenet_safe"`)
    await queryRunner.query(`DROP TABLE "safenet_account_guarantee"`)
    await queryRunner.query(`DROP TABLE "safenet_account"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_be41ddbe1b23a35de85abd6b76"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction_funds_settlement"`)
    await queryRunner.query(`DROP TABLE "safenet_transaction"`)
  }
}
