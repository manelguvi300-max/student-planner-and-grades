import { json } from "@/lib/api-server"
import { XAPI_VERSION } from "@/lib/xapi"

/** GET /api/xapi/about: qué versión de xAPI entiende este LRS. Pública, como pide el estándar. */
export const GET = () => json({ version: [XAPI_VERSION] })
