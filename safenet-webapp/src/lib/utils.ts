import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

const enum RequestStatus {
  Idle,
  Loading,
  Success,
  Error,
}

const MAX_UINT256 = BigInt(2) ** BigInt(256) - BigInt(1)

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const IS_IFRAME = window.self !== window.top

/**
 * Compares two strings and returns whether they are the same.
 * @param a - The first string to compare.
 * @param b - The second string to compare.
 * @param ignoreCase - Optional. Specifies whether the comparison should be case-insensitive. Default is true.
 * @returns True if the strings are the same, false otherwise.
 */
function sameString(a: string, b: string, ignoreCase = true): boolean {
  return ignoreCase ? a.toLowerCase() === b.toLowerCase() : a === b
}

/**
 * Checks if two hexadecimal strings are the same, ignoring case by default.
 * @param a - The first hexadecimal string.
 * @param b - The second hexadecimal string.
 * @param ignoreCase - Optional. If true, the comparison is case-insensitive. Default is true.
 * @returns True if the hexadecimal strings are the same, false otherwise.
 */
function sameHexString(a: string, b: string, ignoreCase = true): boolean {
  const normalized = (s: string) => s.toLowerCase().replace(/^0x/, "")
  return sameString(normalized(a), normalized(b), ignoreCase)
}

export { MAX_UINT256, IS_IFRAME, sameHexString, cn, RequestStatus }
