import { ConfigFactory } from '@nestjs/config'
import fs from 'fs'
import yaml from 'js-yaml'
import { z } from 'zod'

import { InvalidConfigurationError } from './config.errors'

const getConfig = <T extends Record<string, unknown>>(path: string, schema: z.ZodSchema<T>): T => {
  // Load default config file
  const defaultConfig = yaml.load(fs.readFileSync(path, 'utf8')) as Record<string, any>

  // Load external config file or plain text config from env variable CONFIG_YAML
  let externalConfig
  if (process.env.CONFIG_YAML) {
    if (fs.existsSync(path) && fs.lstatSync(path).isFile()) {
      externalConfig = yaml.load(fs.readFileSync(process.env.CONFIG_YAML, 'utf8')) as Record<string, any>
    } else {
      externalConfig = yaml.load(process.env.CONFIG_YAML) as Record<string, any>
    }
  }

  // Merge and parse the final config file
  const { success, error, data } = schema.safeParse(externalConfig || defaultConfig)

  if (!success) {
    throw new InvalidConfigurationError(error)
  }

  return data
}

const load =
  <T extends Record<string, unknown>>(path: string, schema: z.ZodSchema<T>): ConfigFactory<T> =>
  () =>
    getConfig<T>(path, schema)

export { load }
