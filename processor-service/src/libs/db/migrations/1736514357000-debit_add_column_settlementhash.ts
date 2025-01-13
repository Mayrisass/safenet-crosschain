import { MigrationInterface, QueryRunner } from 'typeorm'

export class DebitAddColumnSettlementHash_1736514357000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                ADD COLUMN "settlementHash" CHARACTER VARYING,
                ADD COLUMN "executedAt" TIMESTAMP`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                DROP COLUMN "settlementHash",
                DROP COLUMN "executedAt"`
    )
  }
}
