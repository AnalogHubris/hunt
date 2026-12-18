import type { Side, Vehicle } from "../types.js";

export interface CheckItem {
  id: string;
  text: string;
  why?: string;
  link?: string;
}

export interface CheckSection {
  id: string;
  title: string;
  items: CheckItem[];
}

export interface BillOfSaleInput {
  sellerName: string;
  sellerAddress: string;
  buyerName: string;
  buyerAddress: string;
  vehicle: Vehicle;
  price: number;
  tradeIn?: string;
  tradeInAllowance?: number;
  date: string;
  odometer?: number;
}

export interface CloseModule {
  code: string;
  name: string;
  checklist: (side: Side, vehicle: Vehicle | undefined, asOfYear: number) => CheckSection[];
  billOfSale: (input: BillOfSaleInput) => string;
}
