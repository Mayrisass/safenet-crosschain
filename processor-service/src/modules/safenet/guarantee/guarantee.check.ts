import { ExecTransactionDTO } from '../dto/exectransaction.dto'

export interface GuaranteeCheck {
  readonly id: string
  check(request: ExecTransactionDTO): Promise<boolean>
}
