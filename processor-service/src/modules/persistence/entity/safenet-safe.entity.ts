import { Column, Entity, PrimaryColumn } from 'typeorm'
import { Address } from 'viem'

@Entity()
export class SafenetSafeEntity {
  @PrimaryColumn()
  safe!: Address
  @PrimaryColumn()
  chainId!: number
  @Column()
  guard!: Address
}
