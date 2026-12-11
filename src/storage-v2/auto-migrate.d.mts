export type MigrationState='v2'|'migrated'|'busy'|'conflict'|'absent';
export interface AutoMigrationResult{status:MigrationState;backupPath?:string;candidatePath?:string}
export type AutoMigrationPhase='claim-durable'|'candidate-building'|'candidate-durable'|'before-retire'|'original-retired'|'retired-verified'|'published';
export interface AutoMigrationOptions{vaultRoot?:string;checkpoint?:(phase:AutoMigrationPhase)=>Promise<void>|void}
export function autoMigrateV1(path:string,options?:AutoMigrationOptions):Promise<AutoMigrationResult>;
export function recoverAutoMigration(path:string,options?:AutoMigrationOptions):Promise<AutoMigrationResult>;
