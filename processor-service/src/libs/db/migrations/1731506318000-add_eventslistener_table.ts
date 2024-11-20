import { MigrationInterface, QueryRunner, Table } from 'typeorm'

const SAFENET_EVENTS_LISTENERS_TABLE = 'safenet_events_listener'

export class AddEventsListenerTable_1731506318000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    //Create table safenet_recipient_signature_request
    await queryRunner.createTable(
      new Table({
        name: SAFENET_EVENTS_LISTENERS_TABLE,
        columns: [
          {
            name: 'jobName',
            type: 'varchar',
            isPrimary: true
          },
          {
            name: 'chainId',
            type: 'int',
            isPrimary: true
          },
          {
            name: 'lastProcessedBlock',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'now()',
            isNullable: false
          },
          {
            name: 'updatedAt',
            type: 'timestamp',
            default: 'now()',
            isNullable: false
          }
        ],
        foreignKeys: []
      })
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(`DROP TABLE "${SAFENET_EVENTS_LISTENERS_TABLE}"`)
  }
}
