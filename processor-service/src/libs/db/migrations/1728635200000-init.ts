import { MigrationInterface, QueryRunner, Table } from 'typeorm'

const SAFENET_SAFE_TABLE = 'safenet_safe'
const SAFENET_TRANSACTION_TABLE = 'safenet_transaction'

export class Init_1728635200000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    //Create table safenet_safe
    await queryRunner.createTable(
      new Table({
        name: `${SAFENET_SAFE_TABLE}`,
        columns: [
          {
            name: 'safe',
            type: 'varchar',
            isPrimary: true
          },
          {
            name: 'chainId',
            type: 'integer',
            isPrimary: true
          },
          {
            name: 'guard',
            type: 'varchar'
          }
        ]
      })
    )

    //Create table safenet_transaction
    await queryRunner.createTable(
      new Table({
        name: `${SAFENET_TRANSACTION_TABLE}`,
        columns: [
          {
            name: 'id',
            type: 'varchar',
            isPrimary: true,
            default: 'uuid_generate_v4()'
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
            name: 'safe',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'srcChainId',
            type: 'integer',
            isNullable: false
          },
          {
            name: 'destChainId',
            type: 'integer',
            isNullable: false
          },
          {
            name: 'safeTxHash',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'to',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'value',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'data',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'operation',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'safeTxGas',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'baseGas',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'gasPrice',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'gasToken',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'refundReceiver',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'signatures',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'fundsReqToken',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'fundsReqAmount',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'processor',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'executionHash',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'settlementHash',
            type: 'varchar',
            isNullable: true
          },
          {
            name: 'status',
            type: 'varchar',
            isNullable: false
          }
        ],
        foreignKeys: []
      })
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(`DROP TABLE ${SAFENET_SAFE_TABLE}`)
    await queryRunner.query(`DROP TABLE ${SAFENET_TRANSACTION_TABLE}`)
  }
}
