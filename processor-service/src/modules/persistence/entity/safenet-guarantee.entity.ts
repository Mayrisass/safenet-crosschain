import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'

import { SafenetSafeEntity } from './safenet-safe.entity'

@Entity('safenet_safe_guarantee')
export class SafenetSafeGuaranteeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @ManyToOne(() => SafenetSafeEntity, (s) => s.guarantees)
  @JoinColumn([
    { name: 'safe', referencedColumnName: 'safe' },
    { name: 'chainId', referencedColumnName: 'chainId' }
  ])
  safe!: SafenetSafeEntity

  @Column({ type: 'varchar' })
  guarantee!: string
}
