import { ConfigFactory, ConfigObject } from '@nestjs/config'
import fs from 'fs'
import yaml from 'js-yaml'
import { ConfigSchema } from './config.schema'
import { InvalidConfigurationError } from './config.error'
import { merge } from 'lodash'

const getConfig = (path: string): ConfigFactory<ConfigObject> => {
  // Load default config file
  const config = yaml.load(fs.readFileSync(path, 'utf8')) as Record<string, any>

  // Load external config file or plain text config from env variable CONFIG_YAML
  let externalConfig = {}
  if (process.env.CONFIG_YAML) {
    if (fs.existsSync(path) && fs.lstatSync(path).isFile()) {
      externalConfig = yaml.load(fs.readFileSync(process.env.CONFIG_YAML, 'utf8')) as Record<string, any>
    } else {
      externalConfig = yaml.load(process.env.CONFIG_YAML) as Record<string, any>
    }
  }

  // Merge and parse the final config file
  const { success, error, data } = ConfigSchema.safeParse(merge({}, config, externalConfig))

  if (!success) {
    throw new InvalidConfigurationError(error)
  }

  return data as Record<string, any> as ConfigFactory<ConfigObject>
}

export const load = (path: string) => (): ConfigFactory<ConfigObject> => getConfig(path)
