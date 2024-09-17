import { useAccount, useConfig, useReadContracts } from "wagmi"
import { useEffect, useMemo, useState } from "react"
import { Address, encodeAbiParameters, encodePacked, getCreate2Address, keccak256, parseAbiParameters, size, zeroAddress } from "viem"
import { SAFE_PROXY_FACTORY_ABI, SAFE_PROXY_FACTORY_ADDRESS, SAFE_SINGLETON_ADDRESS } from "../safe"
import { safe4337Initializer } from "../erc-4337"
import { getBytecode } from "wagmi/actions"

interface SafeVersionResult {
  address: Address | null
  isDeployed: boolean
  isLoading: boolean
  error: Error | null
}

function useSafe4337Address(saltNonce: bigint = 0n): SafeVersionResult {
  const { data, isLoading: isCodeLoading, error } = useReadContracts({
    contracts: [
      {
        abi: SAFE_PROXY_FACTORY_ABI,
        address: SAFE_PROXY_FACTORY_ADDRESS,
        functionName: "proxyCreationCode",
      },
    ],
  })
  const { address: ownerAddress } = useAccount()
  const config = useConfig()
  const [isDeployed, setIsDeployed] = useState(false)
  const [isDeployedLoading, setIsDeployedLoading] = useState(true)
  const [isDeployedError, setIsDeployedError] = useState<Error | null>(null)

  const address = useMemo(() => {
    if (!data || !data[0]?.result || !ownerAddress) return null

    const [{result: proxyCode}] = data
    const bytecode = encodePacked(
      ["bytes", "bytes"],
      [
        proxyCode,
        encodeAbiParameters(
          parseAbiParameters("address singleton"),
          [SAFE_SINGLETON_ADDRESS]
        ),
      ],
    )

    const initializer = safe4337Initializer(ownerAddress)
    const salt = keccak256(encodePacked(["bytes32", "uint256"], [keccak256(initializer), saltNonce]))
    return getCreate2Address({
      from: SAFE_PROXY_FACTORY_ADDRESS,
      salt,
      bytecode,
    })
  }, [data, ownerAddress, saltNonce])

  useEffect(() => {
    getBytecode(config, { address: address ?? zeroAddress })
      .then((accountCode) => setIsDeployed(size(accountCode ?? "0x") > 0))
      .catch((error) => {
        if (error instanceof Error) {
          setIsDeployedError(error)
        } else {
          setIsDeployedError(new Error("Unknown error"))
        }
      })
      .finally(() => setIsDeployedLoading(false))
  }, [address, config])

  return {
    address,
    isDeployed,
    isLoading: isCodeLoading || !ownerAddress || isDeployedLoading,
    error: error || isDeployedError,
  }
}

export { useSafe4337Address }
