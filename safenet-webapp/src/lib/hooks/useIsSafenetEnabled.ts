import {useReadContracts} from "wagmi"
import {useMemo} from "react"
import {Address, decodeAbiParameters} from "viem"
import {GUARD_STORAGE_SLOT, SAFE_ABI} from "../safe"
import {SAFENET_GUARD_ADDRESS, SAFE_ALLOWANCE_MODULE_ADDRESS} from "../../config"
import {sameHexString} from "../utils"
import {useQuery} from "@tanstack/react-query"
import {fetchSafeOffchainSafenetStatus} from "../safenet"
import {HTTPError} from "ky";

interface IsSafenetEnabledResult {
    isEnabled: boolean
    isLoading: boolean
    error: Error | null
}

const DEFAULT_REFETCH_INTERVAL = 10000

function useIsSafenetEnabledOnchain(safeAddress: Address, chainId: number): IsSafenetEnabledResult {
    const {data, isLoading, error} = useReadContracts({
        // without this option, a reverting call doesn't fail the entire hook
        allowFailure: false,
        contracts: [
            {
                abi: SAFE_ABI,
                address: safeAddress,
                functionName: "getStorageAt",
                args: [BigInt(GUARD_STORAGE_SLOT), 1n],
                chainId,
            },
            {
                abi: SAFE_ABI,
                address: safeAddress,
                functionName: "isModuleEnabled",
                args: [SAFE_ALLOWANCE_MODULE_ADDRESS],
                chainId,
            },
        ],
        query: {
            refetchInterval: (state) => {
                if (!state?.state?.data) return DEFAULT_REFETCH_INTERVAL

                const [storageData, isModuleEnabled] = state.state.data
                const decodedAddress = decodeAbiParameters([{type: "address"}], storageData)[0]
                const isEnabled = isModuleEnabled && sameHexString(decodedAddress, SAFENET_GUARD_ADDRESS)

                // We don't want to refetch if the safenet is already enabled
                return isEnabled ? false : DEFAULT_REFETCH_INTERVAL
            },
        },
    })

    const isEnabled = useMemo(() => {
        if (!data || data.length !== 2) return false

        const [storageData, isModuleEnabled] = data
        const decodedAddress = decodeAbiParameters([{type: "address"}], storageData)[0]

        return isModuleEnabled && sameHexString(decodedAddress, SAFENET_GUARD_ADDRESS)
    }, [data])

    return {isEnabled, isLoading, error}
}

function useIsSafeRegisteredWithSafenet(safeAddress: Address, chainId: number) {
    const query = useQuery({
        queryKey: ["isSafeRegisteredWithSafenet", safeAddress, chainId],
        queryFn: () => fetchSafeOffchainSafenetStatus(safeAddress, chainId),
        retry: (failureCount, error) => {
            if (error instanceof HTTPError && error.response.status === 404) {
                return false
            }

            return failureCount < 3
        }
    })

    return query
}

export {useIsSafenetEnabledOnchain, useIsSafeRegisteredWithSafenet}
