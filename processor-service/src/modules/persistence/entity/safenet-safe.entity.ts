import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm'
import { Address } from 'viem'

import { SafenetAccountEntity } from './safenet-account.entity'

@Entity('safenet_safe')
export class SafenetSafeEntity {
  @PrimaryColumn()
  address!: Address
  @PrimaryColumn()
  chainId!: number

  @ManyToOne(() => SafenetAccountEntity, (account) => account.safes)
  @JoinColumn([{ name: 'accountId', referencedColumnName: 'id' }])
  account!: SafenetAccountEntity

  @Column()
  guard!: Address
  @Column({ default: true })
  active!: boolean
}
