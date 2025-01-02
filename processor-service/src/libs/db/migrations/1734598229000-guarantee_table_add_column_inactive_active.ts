import { MigrationInterface, QueryRunner } from 'typeorm'

export class GuaranteeTableAddColumnInactiveActive_1734598229000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(
      `ALTER TABLE "safenet_account_guarantee"
                ADD COLUMN "inactiveAfter" TIMESTAMP NOT NULL, 
                ADD COLUMN "activeAfter" TIMESTAMP NOT NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(
      `ALTER TABLE "safenet_account_guarantee"
                DROP COLUMN "inactiveAfter", 
                DROP COLUMN "activeAfter"`
    )
  }
}
