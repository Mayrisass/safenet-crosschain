import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { Address } from 'viem'

import { SafenetAccountEntity } from './safenet-account.entity'

@Entity('safenet_account_guarantee')
export class SafenetAccountGuaranteeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'varchar' })
  guarantee!: Address

  @Column()
  inactiveAfter!: Date

  @Column()
  activeAfter!: Date

  @ManyToOne(() => SafenetAccountEntity, (account) => account.guarantees)
  @JoinColumn([{ name: 'accountId', referencedColumnName: 'id' }])
  account!: SafenetAccountEntity
}
