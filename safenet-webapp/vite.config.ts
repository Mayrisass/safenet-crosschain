import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import path from "path"

const REQUIRED_ENV_VARS = [
  "VITE_SAFENET_GUARD_ADDRESS",
  "VITE_ALLOWANCE_MODULE_ADDRESS",
  "VITE_SAFENET_API_URL",
]

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")

  const missingEnvVars = REQUIRED_ENV_VARS.filter((key) => !env[key])
  if (missingEnvVars.length > 0) {
    throw new Error(`Missing environment variables: ${missingEnvVars.join(", ")}`)
  }

  return {
    plugins: [react()],
    build: {
      target: "esnext",
    },
    server: {
      cors: {
        origin: "*",
        methods: "GET",
        allowedHeaders: "X-Requested-With, content-type, Authorization",
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  }
})
