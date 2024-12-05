import { ConfigFactory } from '@nestjs/config'
import fs from 'fs'
import Handlebars from 'handlebars'
import yaml from 'js-yaml'
import { z } from 'zod'

import { InvalidConfigurationError } from './config.errors'

/**
 * Loads the configuration from the given path, and validates the configuration.
 * YAML config supports Handlebars template syntax to replace values with environment variables (SAFENET_*)
 * e.g foo: {{ env.SAFENET_FOO }}
 * @param path - The path to the default configuration file (can be overridden with CONFIG_YAML env variable)
 * @param schema - The schema to validate the configuration against
 * @returns The validated configuration object.
 */
const getConfig = <T extends Record<string, unknown>>(path: string, schema: z.ZodSchema<T>): T => {
  // Load the raw YAML file
  let rawYaml: string
  if (process.env.CONFIG_YAML && fs.existsSync(process.env.CONFIG_YAML)) {
    rawYaml = fs.readFileSync(process.env.CONFIG_YAML, 'utf8')
  } else {
    rawYaml = fs.readFileSync(path, 'utf8')
  }

  // Compile the YAML file as a Handlebars template
  const template = Handlebars.compile(rawYaml)

  // Render the template using environment variables
  const renderedYaml = template({
    env: Object.keys(process.env).reduce((acc, key) => {
      // Only include environment variables that start with SAFENET_
      if (key.startsWith('SAFENET_')) {
        acc[key] = process.env[key]
      }
      return acc
    }, {})
  })

  // Parse the rendered YAML
  const config = yaml.load(renderedYaml) as Record<string, any>

  // Merge and parse the final config file
  const { success, error, data } = schema.safeParse(config)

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
