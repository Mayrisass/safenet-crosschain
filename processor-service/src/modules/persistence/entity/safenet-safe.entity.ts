import { Column, Entity, OneToMany, PrimaryColumn } from 'typeorm'
import { Address } from 'viem'

import { SafenetSafeGuaranteeEntity } from './safenet-guarantee.entity'

@Entity('safenet_safe')
export class SafenetSafeEntity {
  @PrimaryColumn()
  safe!: Address
  @PrimaryColumn()
  chainId!: number
  @Column()
  guard!: Address
  @Column({ default: true })
  active!: boolean
  @OneToMany(() => SafenetSafeGuaranteeEntity, (guarantee) => guarantee.safe, {
    cascade: ['insert', 'update', 'remove'],
    onDelete: 'CASCADE'
  })
  guarantees!: SafenetSafeGuaranteeEntity[]
}
