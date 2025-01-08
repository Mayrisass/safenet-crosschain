import { MigrationInterface, QueryRunner } from 'typeorm'

export class TransactionAddColumnAttestationHash_1736161408000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction"
                ADD COLUMN "attestationHash" CHARACTER VARYING,
                ADD COLUMN "fulfilledAt" TIMESTAMP`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                ADD COLUMN "index" INTEGER NOT NULL,
                ADD COLUMN "initAt" TIMESTAMP`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction"
                DROP COLUMN "attestationHash",
                DROP COLUMN "fulfilledAt"`
    )
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                DROP COLUMN "index",
                DROP COLUMN "initAt"`
    )
  }
}
