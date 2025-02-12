import { MigrationInterface, QueryRunner, Table } from 'typeorm'

const SAFENET_ALLOWANCE_TABLE = 'safenet_allowance'

export class AddAllowanceTable1738858858000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.createTable(
      new Table({
        name: SAFENET_ALLOWANCE_TABLE,
        columns: [
          {
            name: 'id',
            type: 'uuid',
            default: 'uuid_generate_v4()',
            isPrimary: true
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
          },
          {
            name: 'chainId',
            type: 'int',
            isNullable: false
          },
          {
            name: 'safe',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'token',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'spender',
            type: 'varchar',
            isNullable: false
          }
        ],
        foreignKeys: [],
        uniques: [
          {
            name: 'unique_allowance_spender',
            columnNames: ['chainId', 'safe', 'token', 'spender']
          }
        ]
      })
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(`DROP TABLE "${SAFENET_ALLOWANCE_TABLE}"`)
  }
}
