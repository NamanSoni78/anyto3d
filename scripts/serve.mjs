import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const page = readFileSync('dist/index.html')
const port = Number(process.env.PORT || 3000)
createServer((req, res) => {
  if (!['/', '/index.html'].includes(req.url)) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(page)
}).listen(port, '0.0.0.0', () => console.log('anyto3d running on http://localhost:' + port))
