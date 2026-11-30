/**
 * Public API of the Typert analyzer, compiler-independent model, and
 * model-driven artifact emitters. The repository build runs them through
 * `scripts/generate-typert.ts` before compiling packages.
 * @module @game-agent/typert-generator
 */

export { WorkspaceAnalyzer, WorkspaceCaches, TypertAnalysisError } from './analyzer.ts'
export type { AnalysisMode, DiscoveredTypertPackage, WorkspaceAnalyzerOptions } from './analyzer.ts'
export { FaceModelEmitter, TypertEmitError } from './emitter.ts'
export type { ModelEmitResult } from './emitter.ts'
export { TypeGraphRenderer, TypeGraphRenderError } from './renderer.ts'
export { findWorkspaceRoot, WorkspaceTypertGenerator } from './workspace.ts'
export type { WorkspaceEmitResult, WorkspaceTypertGeneratorOptions } from './workspace.ts'
export { writePackageArtifacts, writeWorkspaceArtifacts } from './artifact-files.ts'
export type * from './model.ts'
