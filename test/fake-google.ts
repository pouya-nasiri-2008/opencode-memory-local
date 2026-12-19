import { GOOGLE_DRIVE_APPDATA_SCOPE } from "../src/sync-provider.ts"

// Offline fake of Google OAuth + Drive v3 appDataFolder, shared by the
// provider and engine tests. No network, no timers.

export function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  })
}

export type FakeFile = {
  id: string
  name: string
  data: string
  version: number
  modifiedTime: string
}

export class FakeGoogle {
  files = new Map<string, FakeFile>()
  private nextId = 1
  validTokens = new Set<string>(["good-token"])
  devicePolls = 0
  slowDownOnce = false
  denyDevice = false
  neverApprove = false
  omitMetadataEtag = false
  lastDeviceScope = ""
  lastRefreshToken = ""
  lastRevokeToken = ""

  seed(name: string, data: string): FakeFile {
    const file: FakeFile = {
      id: `file-${this.nextId++}`,
      name,
      data,
      version: 1,
      modifiedTime: "2026-12-19T00:00:00.000Z",
    }
    this.files.set(file.id, file)
    return file
  }

  private etagOf(file: FakeFile): string {
    return `"v${file.version}"`
  }

  fetch: any = async (input: any, init?: any) => {
    const url = String(input)
    const method = String(init?.method ?? "GET")
    const headers = new Headers(init?.headers)
    const bodyText = init?.body ? String(init.body) : ""

    if (url.startsWith("https://oauth2.googleapis.com/device/code")) {
      const params = new URLSearchParams(bodyText)
      this.lastDeviceScope = params.get("scope") ?? ""
      return jsonResponse(200, {
        device_code: "dev-1",
        user_code: "ABCD-EFGH",
        verification_url: "https://www.google.com/device",
        expires_in: 1800,
        interval: 5,
      })
    }
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const params = new URLSearchParams(bodyText)
      const grant = params.get("grant_type")
      if (grant === "urn:ietf:params:oauth:grant-type:device_code") {
        if (this.denyDevice)
          return jsonResponse(403, {
            error: "access_denied",
            error_description: "Forbidden",
          })
        this.devicePolls++
        if (this.neverApprove)
          return jsonResponse(428, {
            error: "authorization_pending",
            error_description: "Pending",
          })
        if (this.slowDownOnce && this.devicePolls === 1)
          return jsonResponse(403, {
            error: "slow_down",
            error_description: "Too fast",
          })
        if (this.devicePolls < 3)
          return jsonResponse(428, {
            error: "authorization_pending",
            error_description: "Pending",
          })
        return jsonResponse(200, {
          access_token: "good-token",
          refresh_token: "refresh-1",
          expires_in: 3600,
          token_type: "Bearer",
          scope: GOOGLE_DRIVE_APPDATA_SCOPE,
        })
      }
      if (grant === "refresh_token") {
        this.lastRefreshToken = params.get("refresh_token") ?? ""
        if (this.lastRefreshToken !== "refresh-1")
          return jsonResponse(400, { error: "invalid_grant" })
        this.validTokens.add("good-token-2")
        return jsonResponse(200, {
          access_token: "good-token-2",
          expires_in: 3600,
          token_type: "Bearer",
          scope: GOOGLE_DRIVE_APPDATA_SCOPE,
        })
      }
      return jsonResponse(400, { error: "unsupported_grant_type" })
    }
    if (url.startsWith("https://oauth2.googleapis.com/revoke")) {
      const params = new URLSearchParams(bodyText)
      this.lastRevokeToken = params.get("token") ?? ""
      return new Response(null, { status: 200 })
    }

    const auth = headers.get("authorization") ?? ""
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : ""
    if (!this.validTokens.has(bearer))
      return jsonResponse(401, {
        error: { code: 401, message: "Invalid Credentials" },
      })

    const u = new URL(url)
    const isUpload = u.pathname.startsWith("/upload/drive/v3/files")

    if (!isUpload && method === "GET" && u.pathname === "/drive/v3/files") {
      const q = u.searchParams.get("q") ?? ""
      const name = q.match(/name = '([^']*)'/)?.[1]
      const files = [...this.files.values()]
        .filter((f) => !name || f.name === name)
        .map((f) => ({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime,
          version: f.version,
        }))
      return jsonResponse(200, { files })
    }
    if (!isUpload && method === "POST" && u.pathname === "/drive/v3/files") {
      const meta = JSON.parse(bodyText)
      const file = this.seed(String(meta.name), "")
      return jsonResponse(201, { id: file.id, name: file.name })
    }
    const fileId = u.pathname.match(/\/files\/([^/]+)$/)?.[1]
    const file = fileId ? this.files.get(fileId) : undefined
    if (!file)
      return jsonResponse(404, {
        error: { code: 404, message: "File not found" },
      })

    if (!isUpload && method === "GET" && u.searchParams.get("alt") === "media") {
      return new Response(file.data, {
        status: 200,
        headers: { ETag: this.etagOf(file) },
      })
    }
    if (!isUpload && method === "GET") {
      return jsonResponse(
        200,
        {
          id: file.id,
          name: file.name,
          modifiedTime: file.modifiedTime,
          version: file.version,
        },
        this.omitMetadataEtag ? {} : { ETag: this.etagOf(file) },
      )
    }
    if (!isUpload && method === "DELETE") {
      this.files.delete(file.id)
      return new Response(null, { status: 204 })
    }
    if (isUpload && method === "PATCH") {
      const ifMatch = headers.get("if-match")
      if (ifMatch && ifMatch !== this.etagOf(file))
        return jsonResponse(412, {
          error: { code: 412, message: "Precondition Failed" },
        })
      file.data = bodyText
      file.version++
      file.modifiedTime = new Date().toISOString()
      return jsonResponse(
        200,
        { id: file.id, name: file.name, version: file.version },
        { ETag: this.etagOf(file) },
      )
    }
    return jsonResponse(400, {
      error: { code: 400, message: `unhandled ${method} ${u.pathname}` },
    })
  }
}
