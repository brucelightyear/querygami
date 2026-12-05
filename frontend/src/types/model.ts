/** Alias lisibles des types générés depuis le contrat OpenAPI du backend. */
import type { components } from './api.gen'

type S = components['schemas']

export type AnalyzeResponse = S['AnalyzeResponse']
export type RelationalModel = S['RelationalModel']
export type ModelNode = S['Node']
export type ModelEdge = S['Edge']
export type NodeType = S['NodeType']
export type Diagnostic = S['Diagnostic']
export type Span = S['Span']
export type LineageEntry = S['LineageEntry']
export type LineageFacet = S['LineageFacet']
export type DialectInfo = S['DialectInfo']
export type Example = S['Example']
export type FormatResponse = S['FormatResponse']
export type AttributeRef = S['AttributeRef']
export type OutputAttribute = S['OutputAttribute']
export type Scope = S['Scope']
