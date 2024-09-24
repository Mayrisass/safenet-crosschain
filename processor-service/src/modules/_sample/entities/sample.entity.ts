import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm'

@Entity()
export class SampleEntity {
  @PrimaryGeneratedColumn()
  id!: number
  @Column()
  message!: string
  @CreateDateColumn()
  createdAt!: string
}
