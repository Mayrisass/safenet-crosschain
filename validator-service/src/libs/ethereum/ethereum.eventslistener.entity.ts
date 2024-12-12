import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import { Column, CreateDateColumn, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import { Entity } from 'typeorm'

@Entity('safenet_events_listener')
export class EventsListenerEntity {
  @PrimaryColumn()
  jobName!: string
  @PrimaryColumn()
  chainId!: number

  @Column({ type: 'bigint', transformer: bigintTransformer })
  lastProcessedBlock!: bigint

  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date
}
