import { Injectable } from '@nestjs/common'
import { ExecTransactionDTO } from '../dto/exectransaction.dto'
import { GuaranteeCheck } from './guarantee.check'
import { GuaranteeCheckError } from '../safenet.error'
import { Address, Hex, recoverMessageAddress } from 'viem'

@Injectable()
export class RecipientSignatureGuaranteeCheck implements GuaranteeCheck {
  id = 'recipient_signature'

  async check(request: ExecTransactionDTO): Promise<boolean> {
    const { signatures, safeTxHash, dataDecoded } = request

    if (dataDecoded.method !== 'transfer') {
      return true
    }

    // Extract recipient
    const recipient = dataDecoded.parameters[0].value

    // signatures is a list of 65 bytes long signatures
    // Take the latest one and verify it against the recipient address
    const latestSignature = `0x${signatures.substring(signatures.length - 130)}` as Hex

    let recoveredAddress: Address
    try {
      recoveredAddress = await recoverMessageAddress({
        message: { raw: safeTxHash },
        signature: latestSignature
      })
    } catch (error) {
      throw new GuaranteeCheckError('recipient_signature', `Unknown error ${error}`)
    }

    if (recoveredAddress !== recipient) {
      throw new GuaranteeCheckError(
        'recipient_signature',
        `Invalid recipient signer recovered: ${recoveredAddress} !== ${recipient}`
      )
    }

    return true
  }
}
