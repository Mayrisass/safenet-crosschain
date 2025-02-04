import { ISafenetAttestationHandler } from '../../typechain-types'

function getProtocolChangeStructFromContractOutput(
  protocolGuaranteesArray: ISafenetAttestationHandler.ProtocolGuaranteesUpdateConfigStructOutput
): ISafenetAttestationHandler {
  return {
    protocolGuarantees: protocolGuaranteesArray[0],
    timestamp: protocolGuaranteesArray[1]
  }
}

export { getProtocolChangeStructFromContractOutput }
