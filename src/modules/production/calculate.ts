/**
 * Deterministic production calculation. Pure functions, no LLM: the owner must be able to predict and verify every number on the plan.
 * - calculateBuffer(reserved, buffer): walk-in buffer (fixed or percentage of reserved), at least buffer.minimumQuantity.
 * - calculatePlanLine({ reserved, buffer, capacity }): plan line; reserved quantity always has priority over the buffer, and
 *   when capacity is not enough the buffer is reduced and capacityLimited is set.
 * - finalQuantity(line, manualAdjustment): final quantity including the owner's adjustment, never below confirmed reservations.
 */
export type BufferType = 'fixed' | 'percentage';

export interface ProductionBuffer {
  type: BufferType;
  value: number;
  minimumQuantity: number;
}

export interface PlanLineInput {
  reserved: number;
  buffer: ProductionBuffer;
  capacity: number;
}

export interface PlanLine {
  reserved: number;
  calculatedBuffer: number;
  appliedBuffer: number;
  autoQuantity: number;
  capacity: number;
  capacityLimited: boolean;
}

export function calculateBuffer(reserved: number, buffer: ProductionBuffer): number {
  const raw = buffer.type === 'fixed' ? buffer.value : Math.ceil((reserved * buffer.value) / 100);
  return Math.max(raw, buffer.minimumQuantity);
}

export function calculatePlanLine({ reserved, buffer, capacity }: PlanLineInput): PlanLine {
  const calculatedBuffer = calculateBuffer(reserved, buffer);
  const room = Math.max(capacity - reserved, 0);
  const appliedBuffer = Math.min(calculatedBuffer, room);
  return {
    reserved,
    calculatedBuffer,
    appliedBuffer,
    autoQuantity: reserved + appliedBuffer,
    capacity,
    capacityLimited: appliedBuffer < calculatedBuffer,
  };
}

export function finalQuantity(line: Pick<PlanLine, 'reserved' | 'autoQuantity'>, manualAdjustment: number): number {
  return Math.max(line.reserved, line.autoQuantity + manualAdjustment);
}
