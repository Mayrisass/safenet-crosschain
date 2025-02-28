import fs from 'fs'
import path from 'path'

/**
 * Caches the current test state to a JSON file.
 * @param fileName - The name of the file to cache the state to
 * @param state - Current state of the test execution
 */
function cacheTestState(fileName: string, state: Record<string, unknown>) {
  const testStateJson = JSON.stringify(state)
  const cacheDir = path.dirname(fileName)
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true })
  }

  fs.writeFileSync(fileName, testStateJson, { encoding: 'utf8' })
}

/**
 * Removes the cached test state file if it exists.
 */
function clearTestState(fileName: string): void {
  if (fs.existsSync(fileName)) {
    fs.unlinkSync(fileName)
  }
}

/**
 * Loads the previously cached test state from the JSON file.
 * @returns The cached test state object if the file exists, undefined otherwise
 */
function loadTestState<T extends Record<string, unknown>>(fileName: string): T | undefined {
  if (!fs.existsSync(fileName)) {
    return
  }

  const testStateJson = fs.readFileSync(fileName, 'utf8')
  return JSON.parse(testStateJson)
}

export { cacheTestState, clearTestState, loadTestState }
