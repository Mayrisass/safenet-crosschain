import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSafeAddressToDebit1737985989850 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add the column as nullable
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
       ADD COLUMN "safe" CHARACTER VARYING`
    )

    // Populate the new column using data from the parent table
    await queryRunner.query(
      `UPDATE "safenet_transaction_debit"
       SET "safe" = (
         SELECT safenet_transaction."safe"
         FROM "safenet_transaction"
         WHERE safenet_transaction."id" = safenet_transaction_debit."txId"
       )`
    )

    // Alter the column to enforce NOT NULL constraint
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
       ALTER COLUMN "safe" SET NOT NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                    DROP COLUMN "safe"`
    )
  }
}
