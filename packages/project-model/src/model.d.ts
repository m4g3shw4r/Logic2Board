/** Logic2Board IR 1.0.0. Null means unavailable; empty arrays mean an observed empty inventory within adapter scope. */
export type MaturityState = "verified" | "provisional" | "unknown" | "conflicting" | "stale" | "blocked";
export type DesignStage = "schematic_only" | "footprints_imported" | "placement_in_progress" | "routing_in_progress" | "electrically_closed" | "fabrication_candidate";
export interface Provenance { sourceId: string; start: number; end: number }
export interface Observation<T> { value: T | null; state: MaturityState; provenance: Provenance[] }
export interface Entity { id: string; provenance: Provenance[] }
export interface Point { x: number; y: number; rotation?: number | null }
export interface RawConstruct { token: string; text: string; provenance: Provenance[] }
export interface Unsupported extends RawConstruct { state: "unknown"; reason: string }
export interface Finding {
  code: string; state: MaturityState; severity: "error" | "warning";
  message: string; action: string; entities: string[]; provenance: Provenance[];
}
export interface Source {
  id: string; sha256: string; format: string; formatVersion: string | null;
  adapter: {id:string;format:string;formatVersion:string;formatGeneration:number|null;status:string;capabilities:{read:boolean;write:false;nativeCheck:false};coverage:string;netEncoding:string} | null;
  generator: string | null; generatorVersion: string | null; nativeToolVersion: string | null; validationPath: string;
  derivedFrom?: {sourceId:string;sha256:string}[]; invocation?: {executable:string;args:string[]};
}
export interface Pin extends Entity { number: Observation<string>; name: Observation<string>; electricalType: Observation<string>; net: Observation<string> }
export interface Symbol extends Entity {
  reference: Observation<string>; value: Observation<string>; footprint: Observation<string>; libraryId: Observation<string>;
  unit: Observation<number>; onBoard: Observation<boolean>; position?: Observation<Point>; pins: Pin[]; pinInventory: Observation<boolean>;
  instances: {project:string|null;path:string|null;reference:Observation<string>;unit:Observation<number>;provenance:Provenance[]}[];
  ruleMetadata: Observation<RawConstruct>;
}
export interface SchematicNet extends Entity {name:Observation<string>;members:{reference:Observation<string>;pin:Observation<string>;provenance:Provenance[]}[]}
export interface Schematic extends Entity {
  symbols: Symbol[]; nets: SchematicNet[]; connectivity: Observation<boolean>;
  hierarchy: (Entity & {name:Observation<string>;file:Observation<string>;raw:RawConstruct})[]; unknown: Unsupported[];
}
export interface Pad extends Entity {
  number: Observation<string>; type: Observation<string>; shape: Observation<string>; position: Observation<Point>;
  size: Observation<Point>; layers: Observation<string[]>; net: Observation<string>; pinFunction: Observation<string>; pinType: Observation<string>;
  ruleMetadata: Observation<RawConstruct>;
}
export interface Footprint extends Entity {
  libraryId: Observation<string>; reference: Observation<string>; value: Observation<string>; position: Observation<Point>;
  placement: Observation<"position_recorded"|"unplaced"|"unknown">; layer: Observation<string>; attributes: Observation<string[]>;
  schematicPath: Observation<string>; pads: Pad[]; ruleMetadata: Observation<RawConstruct>;
}
export interface BoardNet extends Entity {code:Observation<string>;name:Observation<string>}
export interface Track extends Entity {kind:string;start:Observation<Point>;end:Observation<Point>;mid:Observation<Point>;width:Observation<number>;layer:Observation<string>;net:Observation<string>}
export interface Via extends Entity {position:Observation<Point>;size:Observation<number>;drill:Observation<number>;layers:Observation<string[]>;net:Observation<string>;ruleMetadata:Observation<RawConstruct>}
export interface Zone extends Entity {net:Observation<string>;layers:Observation<string[]>;keepout:Observation<boolean>;ruleMetadata:Observation<RawConstruct>}
export interface Layer extends Entity {ordinal:Observation<number>;name:Observation<string>;type:Observation<string>}
export interface OutlineItem extends Entity {kind:string;start:Observation<Point>;end:Observation<Point>;mid:Observation<Point>;center:Observation<Point>;layer:Observation<string>;raw:RawConstruct}
export interface Board extends Entity {
  footprints:Footprint[];nets:BoardNet[];tracks:Track[];vias:Via[];zones:Zone[];layers:Layer[];
  outline:OutlineItem[];outlineComplete:boolean;thickness:Observation<number>;ruleMetadata:Observation<RawConstruct>;unknown:Unsupported[];
}
export interface Design {irVersion:"1.0.0";units:{length:"mm";angle:"deg"};sources:Source[];schematic:Schematic|null;board:Board|null;findings:Finding[]}
export interface Reconciliation {state:MaturityState;status:"pass"|"fail"|"insufficient_evidence";matches:{reference:string;symbolIds:string[];footprintId:string}[];findings:Finding[]}
export const IR_VERSION: "1.0.0";
export const MATURITY_STATES: readonly MaturityState[];
export const DESIGN_STAGES: readonly DesignStage[];
export function observation<T>(value:T|null,state?:MaturityState,provenance?:Provenance[]):Observation<T>;
export function finding(code:string,state:MaturityState,message:string,action:string,entities?:string[],provenance?:Provenance[]):Finding;
export function aggregateState(states:MaturityState[]):MaturityState;
export function createDesign():Design;
export function evidenceFreshness(evidence:{sourceHashes:Record<string,string>}|null,sources:Source[]):Observation<boolean>;
