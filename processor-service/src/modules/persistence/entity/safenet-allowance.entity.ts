import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'
import { Address } from 'viem'

@Entity('safenet_allowance')
export class SafenetAllowanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @Column()
  chainId!: number

  @Column()
  safe!: Address

  @Column()
  token!: Address

  @Column()
  spender!: Address
}
