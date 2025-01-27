import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSafeAddressToDebit1737985989850 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                    ADD COLUMN "safe" CHARACTER VARYING NOT NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "safenet_transaction_debit"
                    DROP COLUMN "safe"`
    )
  }
}
