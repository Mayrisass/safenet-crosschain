import { MigrationInterface, QueryRunner, Table } from 'typeorm'

const SAFENET_SAFE_TABLE = 'safenet_safe'
const SAFENET_SAFE_GUARANTEE_TABLE = 'safenet_safe_guarantee'

export class AddGuarantess_1728635201000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    //Create table safe_safe_guarantee
    await queryRunner.createTable(
      new Table({
        name: SAFENET_SAFE_GUARANTEE_TABLE,
        columns: [
          {
            name: 'id',
            type: 'varchar',
            isPrimary: true
          },
          {
            name: 'safe',
            type: 'varchar'
          },
          {
            name: 'chainId',
            type: 'integer'
          },
          {
            name: 'guarantee',
            type: 'varchar'
          }
        ],
        foreignKeys: [
          {
            name: `${SAFENET_SAFE_GUARANTEE_TABLE}_safe_fk`,
            referencedTableName: SAFENET_SAFE_TABLE,
            referencedColumnNames: ['safe', 'chainId'],
            columnNames: ['safe', 'chainId'],
            onDelete: 'CASCADE'
          }
        ]
      })
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(
      `ALTER TABLE ${SAFENET_SAFE_GUARANTEE_TABLE} DROP FOREIGN KEY ${SAFENET_SAFE_GUARANTEE_TABLE}_safe_fk`
    )
    await queryRunner.query(`DROP TABLE "${SAFENET_SAFE_GUARANTEE_TABLE}"`)
  }
}
