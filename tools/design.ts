// Opens the level designer, on this computer only. It edits one JSON file:
//
//   npm run design                     designs/levels.json
//   npm run design -- other.json       any other file
//
// A file that does not exist yet starts with the levels the game has now.
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage } from "node:http"
import { stripTypeScriptTypes } from "node:module"
import { dirname, join, relative, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { readBloodLevels, readLevelFile, writeLevelFile } from "../designer/format.ts"

const project = fileURLToPath(new URL("..", import.meta.url))
const chosenFile = process.argv[2]
const file = chosenFile ? resolve(chosenFile) : join(project, "designs", "levels.json")
const port = Number(process.env.PORT ?? 4176)
const address = `http://127.0.0.1:${port}`
const LARGEST_REQUEST = 5_000_000

const readPage = (name: string) => readFileSync(join(project, "designer", name), "utf8")
const readScript = (name: string) => stripTypeScriptTypes(readPage(name)).replaceAll(/(from\s+"\.\/[\w-]+)\.ts"/g, '$1.js"')
const PAGES: Record<string, { type: string; read(): string }> = {
  "/": { type: "text/html", read: () => readPage("index.html") },
  "/style.css": { type: "text/css", read: () => readPage("style.css") },
  "/designer.js": { type: "text/javascript", read: () => readScript("designer.ts") },
  "/format.js": { type: "text/javascript", read: () => readScript("format.ts") },
}

function openLevels() {
  const isNew = !existsSync(file)
  const levels = isNew
    ? { levels: readBloodLevels(readFileSync(join(project, "game", "levels.blood"), "utf8")) }
    : readLevelFile(JSON.parse(readFileSync(file, "utf8")))
  return { fileName: relative(process.cwd(), file), isNew, file: levels }
}

async function saveLevels(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > LARGEST_REQUEST) throw Error("that is too much to save")
    chunks.push(chunk)
  }
  const text = writeLevelFile(readLevelFile(JSON.parse(Buffer.concat(chunks).toString("utf8"))))
  mkdirSync(dirname(file), { recursive: true })
  // Written beside it and then moved, so that a crash cannot leave half a file.
  const unfinished = `${file}.unfinished`
  writeFileSync(unfinished, text)
  renameSync(unfinished, file)
}

const server = createServer(async (request, response) => {
  const answer = (status: number, type: string, body: string) =>
    response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }).end(body)
  // Other web sites must not be able to read or write the file through the browser.
  const isOurs = [`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host ?? "")
    && (!request.headers.origin || request.headers.origin === `http://${request.headers.host}`)
  if (!isOurs) return answer(403, "text/plain", "not from here")
  try {
    if (request.url === "/levels" && request.method === "GET") {
      return answer(200, "application/json", JSON.stringify(openLevels()))
    }
    if (request.url === "/levels" && request.method === "PUT") {
      await saveLevels(request)
      return answer(200, "text/plain", "saved")
    }
    const page = PAGES[request.url ?? ""]
    if (page && request.method === "GET") return answer(200, page.type, page.read())
    answer(404, "text/plain", "not found")
  } catch (problem) {
    answer(400, "text/plain", problem instanceof Error ? problem.message : String(problem))
  }
})

server.on("error", problem => {
  const isTaken = (problem as NodeJS.ErrnoException).code === "EADDRINUSE"
  console.error(isTaken ? `Something is already at ${address}. Is the designer open? PORT=4180 picks another.` : problem.message)
  process.exit(1)
})
server.listen(port, "127.0.0.1", () => {
  console.log(`level designer: ${address}\nsaves to ${file}\nctrl-c stops it`)
  if (process.platform === "darwin" && !process.env.NO_OPEN) spawn("open", [address], { stdio: "ignore" })
})
