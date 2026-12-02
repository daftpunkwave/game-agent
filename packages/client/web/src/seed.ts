/** Initial module manifests; owned Client libraries are compiled before shell assembly. */
import * as React from 'react'
import * as ReactJsxRuntime from 'react/jsx-runtime'
import * as ReactDom from 'react-dom'
import * as ReactDomClient from 'react-dom/client'
import * as Kernel from '@game-agent/kernel'
import * as Zod from 'zod'
import * as ReactVirtual from '@tanstack/react-virtual'
import * as ClientStore from '@game-agent/client-store'
import * as UiSlots from '@game-agent/client-ui-slots'
import * as UiPrimitives from '@game-agent/client-ui-primitives'
import * as UiDockkit from '@game-agent/client-ui-dockkit'
import type { GameAgentClientModuleManifest } from '@game-agent/package-manifest'
import { STATIC_MODULE_MANIFEST_EXPORT, type PlatformModule } from './platform.ts'

/** Read the manifest a `staticLinked` library exports beside its ordinary exports. */
function compiledModule(id: string, namespace: object): GameAgentClientModuleManifest {
  const manifest: unknown = Reflect.get(namespace, STATIC_MODULE_MANIFEST_EXPORT)
  if (typeof manifest !== 'object' || manifest === null
    || !('id' in manifest) || manifest.id !== id
    || !('factory' in manifest) || typeof manifest.factory !== 'function'
    || ('meta' in manifest && manifest.meta !== undefined && typeof manifest.meta !== 'function')) {
    throw new Error(`web boot: ${id} must be built with staticLinked before shell assembly`)
  }
  return manifest as GameAgentClientModuleManifest
}

function platform(id: string, exports: Record<string, unknown>): GameAgentClientModuleManifest {
  return { id, factory: () => exports }
}

/**
 * Supply shared third-party identities and package-generated manifests through one protocol.
 * @returns Initial module registrations; JavaScript and metadata factories are not evaluated here.
 */
export function getStaticModules(): readonly GameAgentClientModuleManifest[] {
  return Object.values({
    'react': platform('react', React),
    'react/jsx-runtime': platform('react/jsx-runtime', ReactJsxRuntime),
    'react-dom': platform('react-dom', ReactDom),
    'react-dom/client': platform('react-dom/client', ReactDomClient),
    '@game-agent/kernel': platform('@game-agent/kernel', Kernel),
    'zod': platform('zod', Zod),
    '@tanstack/react-virtual': platform('@tanstack/react-virtual', ReactVirtual),
    '@game-agent/client-store': compiledModule('@game-agent/client-store', ClientStore),
    '@game-agent/client-ui-slots': compiledModule('@game-agent/client-ui-slots', UiSlots),
    '@game-agent/client-ui-primitives': compiledModule('@game-agent/client-ui-primitives', UiPrimitives),
    '@game-agent/client-ui-dockkit': compiledModule('@game-agent/client-ui-dockkit', UiDockkit),
  } satisfies Record<PlatformModule, GameAgentClientModuleManifest>)
}
