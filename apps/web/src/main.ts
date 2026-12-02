/**
 * Responsibilities: The browser entry of the web profile's front end: load the brand font and start the Web boot
 * shell in `#root`.
 * Contracts: Hands the page to `AppWebEntry`, which reads the boot data the host injected, loads the Client
 * plugins, and mounts the UI; the shell reports its own boot failures on the page.
 * Constraints: Runs only in a page the host served with its boot data; a missing `#root` fails at once.
 */
import '@game-agent/client-ui-theme/brand-font.css'
import { AppWebEntry } from '@game-agent/client-web'

const root = document.getElementById('root')
if (root === null) throw new Error('web app: missing #root')
void new AppWebEntry(root).run()
