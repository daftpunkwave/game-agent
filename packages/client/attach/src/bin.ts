#!/usr/bin/env node
/**
 * Responsibilities: Command entry of the terminal attach client.
 * Contracts: Parses the arguments, prints usage for `--help`, runs one attach session over the process streams, and
 *   exits with its code. The first Ctrl+C sends `/cancel` while a person is typing; the second within two seconds, or
 *   any Ctrl+C when input is not a terminal, detaches. The host and the Session keep running.
 * Constraints: Started directly or as a child process by `game-agent attach`, which forwards the exit code.
 */
import { PassThrough } from 'node:stream'
import { ATTACH_USAGE, AttachError, parseAttachArgs, runAttach, type AttachArgs } from './index.ts'
import { interruptDisposition } from './interrupt-disposition.ts'

function parse(): AttachArgs | undefined {
  try {
    const parsed = parseAttachArgs(process.argv.slice(2))
    if (!parsed.help) return parsed
    process.stdout.write(ATTACH_USAGE)
    return undefined
  } catch (error) {
    if (!(error instanceof AttachError)) throw error
    process.stderr.write(`game-agent attach: ${error.message}\n\n${ATTACH_USAGE}`)
    process.exit(error.exitCode)
  }
}

const args = parse()
if (args !== undefined) {
  const interactive = process.stdin.isTTY === true
  const detach = new AbortController()
  // Ctrl+C enters the line stream as `/cancel`, so it is ordered with the person's other input.
  const input = new PassThrough()
  process.stdin.pipe(input)
  let lastInterrupt: number | undefined
  process.on('SIGINT', () => {
    const now = Date.now()
    if (interruptDisposition(interactive, lastInterrupt, now) === 'detach') detach.abort()
    else input.write('/cancel\n')
    lastInterrupt = now
  })
  const code = await runAttach(args, {
    stdin: input,
    stdout: process.stdout,
    stderr: process.stderr,
    env: process.env,
    interactive,
    signal: detach.signal,
  })
  process.stdin.unpipe(input)
  process.exit(code)
}
