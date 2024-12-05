import { Token } from 'src/libs/types'
import { Column, CreateDateColumn, UpdateDateColumn } from 'typeorm'
import { Entity } from 'typeorm'
import { PrimaryGeneratedColumn } from 'typeorm'
import { Address, Hex } from 'viem'

import { bigintTransformer } from '../../../../libs/db/db.utils'

@Entity('safenet_recipient_signature_request')
export class RecipientSignatureRequestEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @Column()
  safe!: Address
  @Column()
  chainId!: number
  @Column()
  message!: Hex
  @Column()
  recipient!: Address
  @Column()
  token!: Token
  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount!: bigint
  @Column({ nullable: true })
  signature?: Hex
}
