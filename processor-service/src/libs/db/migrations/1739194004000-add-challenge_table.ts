import { MigrationInterface, QueryRunner } from 'typeorm'

const TABLE_NAME = 'safenet_transaction_challenge'

export class AddChallengeTable1739194004000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "${TABLE_NAME}"
                                         (
                                             "id"                uuid              NOT NULL DEFAULT uuid_generate_v4(),
                                             "createdAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "updatedAt"         TIMESTAMP         NOT NULL DEFAULT now(),
                                             "debitId"           uuid              NOT NULL,
                                             "settlementHash"    character varying NOT NULL,
                                             "chainId"           integer           NOT NULL,
                                             "status"            character varying NOT NULL,
                                             "challengedBy"      character varying NOT NULL,
                                             "challengedTxHash"  character varying NOT NULL,
                                             "challengedAt"      TIMESTAMP         NOT NULL,
                                             CONSTRAINT "PK_safenet_transaction_challenge" PRIMARY KEY ("id"),
                                             CONSTRAINT "FK_safenet_transaction_challenge_debitId" FOREIGN KEY ("debitId") REFERENCES "safenet_transaction_debit"("id")
                                         )`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "${TABLE_NAME}" DROP CONSTRAINT "FK_safenet_transaction_challenge_debitId"`)
    await queryRunner.query(`DROP TABLE "${TABLE_NAME}"`)
  }
}
