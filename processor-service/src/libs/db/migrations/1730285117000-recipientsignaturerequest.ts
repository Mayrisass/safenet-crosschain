import { MigrationInterface, QueryRunner, Table } from 'typeorm'

const SAFENET_SAFE_RECIPIENT_SIGNATURE_REQUEST_TABLE = 'safenet_recipient_signature_request'

export class RecipientSignatureRequest_1730285117000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<any> {
    //Create table safenet_recipient_signature_request
    await queryRunner.createTable(
      new Table({
        name: SAFENET_SAFE_RECIPIENT_SIGNATURE_REQUEST_TABLE,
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
            name: 'chainId',
            type: 'integer',
            isNullable: false
          },
          {
            name: 'message',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'recipient',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'token',
            type: 'varchar',
            isNullable: false
          },
          {
            name: 'amount',
            type: 'bigint',
            isNullable: false
          },
          {
            name: 'signature',
            type: 'varchar',
            isNullable: true
          }
        ],
        foreignKeys: []
      })
    )
  }

  public async down(queryRunner: QueryRunner): Promise<any> {
    await queryRunner.query(`DROP TABLE "${SAFENET_SAFE_RECIPIENT_SIGNATURE_REQUEST_TABLE}"`)
  }
}
