import type { Side, Vehicle } from "../types.js";
import { utah } from "./utah.js";
import type { BillOfSaleInput, CheckSection, CloseModule } from "./types.js";

export type { BillOfSaleInput, CheckItem, CheckSection, CloseModule } from "./types.js";

/** Add a state by exporting a CloseModule and registering it here. */
const MODULES: Record<string, CloseModule> = { UT: utah };

export function listStates(): { code: string; name: string }[] {
  return Object.values(MODULES).map((m) => ({ code: m.code, name: m.name }));
}

export function closeModule(code: string): CloseModule | undefined {
  return MODULES[code.trim().toUpperCase()];
}

export function checklistFor(code: string, side: Side, vehicle: Vehicle | undefined, asOfYear: number): CheckSection[] | undefined {
  return closeModule(code)?.checklist(side, vehicle, asOfYear);
}

export function billOfSaleFor(code: string, input: BillOfSaleInput): string | undefined {
  return closeModule(code)?.billOfSale(input);
}
