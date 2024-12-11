import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'

import { SafenetAccountGuaranteeEntity } from './safenet-guarantee.entity'
import { SafenetSafeEntity } from './safenet-safe.entity'

@Entity('safenet_account')
export class SafenetAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'varchar', unique: true })
  handle!: string

  @OneToMany(() => SafenetAccountGuaranteeEntity, (guarantee) => guarantee.account, {
    cascade: ['insert', 'update', 'remove'],
    onDelete: 'CASCADE'
  })
  guarantees!: SafenetAccountGuaranteeEntity[]

  @OneToMany(() => SafenetSafeEntity, (safe) => safe.account, {
    cascade: ['insert', 'update', 'remove'],
    onDelete: 'CASCADE'
  })
  safes!: SafenetSafeEntity[]

  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date
}
