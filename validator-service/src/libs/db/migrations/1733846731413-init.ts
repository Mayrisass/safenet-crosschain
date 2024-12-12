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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "safenet_events_listener"`)
  }
}
