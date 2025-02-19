import { MigrationInterface, QueryRunner } from 'typeorm'

const TABLE_NAME = 'safenet_recipient_signature_request'

export class DropRecipientSignatureRequestTable1739451168000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "${TABLE_NAME}"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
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
  }
}
